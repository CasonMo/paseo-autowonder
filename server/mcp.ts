import { createHash } from "node:crypto";
import type { ToolDescriptor } from "../shared/contracts";

const CLIENT_NAME = "paseo-autowonder-workbench";
const CLIENT_VERSION = "1.0.0";
export const DEFAULT_PROTOCOL_VERSION = "2025-06-18";
export const DEFAULT_REQUEST_TIMEOUT_MS = 60_000;
export const DEFAULT_MAX_TOOL_PAGES = 50;
const MAX_SESSION_CACHE = 8;

interface SessionInfo {
  sessionId?: string;
  protocolVersion: string;
  serverName?: string;
  serverVersion?: string;
}

interface HttpResult {
  json: unknown;
  sessionId?: string;
}

export interface McpClientOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxToolPages?: number;
}

export interface McpClient {
  listTools(url: string): Promise<{
    tools: ToolDescriptor[];
    serverName?: string;
    serverVersion?: string;
    protocolVersion?: string;
  }>;
  callTool(
    url: string,
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ data: unknown; isError: boolean; contentText?: string }>;
}

class McpHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "McpHttpError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatTimeout(milliseconds: number): string {
  const seconds = milliseconds / 1000;
  return Number.isInteger(seconds) ? String(seconds) : seconds.toFixed(1);
}

function parseSsePayloads(text: string): unknown[] {
  const payloads: unknown[] = [];
  let dataLines: string[] = [];
  const flush = () => {
    if (dataLines.length === 0) return;
    const payload = dataLines.join("\n");
    dataLines = [];
    try {
      payloads.push(JSON.parse(payload));
    } catch {
      // Ignore keepalive or non-JSON SSE frames.
    }
  };
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
      continue;
    }
    if (line.trim() === "") flush();
  }
  flush();
  return payloads;
}

function pickResponse(payloads: unknown[], id: number): unknown {
  for (const payload of payloads) {
    if (isRecord(payload) && payload.id === id) return payload;
  }
  return payloads.find(
    (payload) => isRecord(payload) && ("result" in payload || "error" in payload),
  );
}

function httpErrorMessage(status: number): string {
  if (status === 401 || status === 403) {
    return `MCP 服务返回 HTTP ${status}，请检查 MCP URL 是否有效、是否已过期。`;
  }
  if (status === 404) {
    return "MCP 服务返回 HTTP 404，请检查 MCP URL 或服务是否可用。";
  }
  return `MCP 服务返回 HTTP ${status}。`;
}

function safeNetworkCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string" && /^[A-Z0-9_]+$/.test(code)) return code;
  const cause = (error as { cause?: unknown }).cause;
  if (typeof cause === "object" && cause !== null) {
    const causeCode = (cause as { code?: unknown }).code;
    if (typeof causeCode === "string" && /^[A-Z0-9_]+$/.test(causeCode)) {
      return causeCode;
    }
  }
  return undefined;
}

function normalizeTool(value: unknown): ToolDescriptor | null {
  if (!isRecord(value) || typeof value.name !== "string" || !value.name) return null;
  return {
    name: value.name,
    description: typeof value.description === "string" ? value.description : "",
    inputSchema: isRecord(value.inputSchema) ? value.inputSchema : {},
    outputSchema: isRecord(value.outputSchema) ? value.outputSchema : undefined,
  };
}

function connectionCacheKey(url: string): string {
  return createHash("sha256").update(url).digest("hex");
}

function sanitizeUnknownForConnection(value: unknown, url: string): unknown {
  if (typeof value === "string") return redactConnectionSecrets(value, url);
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeUnknownForConnection(item, url));
  }
  if (!isRecord(value)) return value;
  const next: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    next[key] = sanitizeUnknownForConnection(item, url);
  }
  return next;
}

export function redactConnectionSecrets(text: string, url: string): string {
  if (!text) return text;
  const secrets = new Set<string>();
  if (url) {
    secrets.add(url);
    try {
      const parsed = new URL(url);
      secrets.add(parsed.pathname);
      for (const segment of parsed.pathname.split("/")) {
        if (segment.length >= 16) secrets.add(segment);
      }
      for (const value of parsed.searchParams.values()) {
        if (value.length >= 8) secrets.add(value);
      }
    } catch {
      // Keep the raw URL secret below when it is not a valid URL.
    }
  }
  let result = text;
  for (const secret of [...secrets]
    .filter((secret) => secret && secret !== "/")
    .sort((left, right) => right.length - left.length)) {
    result = result.split(secret).join("***");
  }
  return result.replace(/https?:\/\/[^\s"'<>]+/gi, "***");
}

function parseToolContent(
  result: unknown,
  url: string,
): {
  data: unknown;
  isError: boolean;
  contentText?: string;
} {
  if (!isRecord(result)) {
    return { data: result ?? null, isError: false };
  }
  const isError = result.isError === true;
  const rawContentText = Array.isArray(result.content)
    ? result.content
        .filter(
          (item) => isRecord(item) && item.type === "text" && typeof item.text === "string",
        )
        .map((item) => String((item as Record<string, unknown>).text))
        .join("\n")
    : undefined;
  const contentText =
    isError && rawContentText !== undefined
      ? redactConnectionSecrets(rawContentText, url)
      : rawContentText;

  if (result.structuredContent !== undefined) {
    return {
      data: isError
        ? sanitizeUnknownForConnection(result.structuredContent, url)
        : result.structuredContent,
      isError,
      contentText,
    };
  }
  if (contentText) {
    try {
      const parsed = JSON.parse(contentText) as unknown;
      return {
        data: isError ? sanitizeUnknownForConnection(parsed, url) : parsed,
        isError,
        contentText,
      };
    } catch {
      return { data: contentText, isError, contentText };
    }
  }
  return {
    data: isError
      ? sanitizeUnknownForConnection(result.content ?? result, url)
      : result.content ?? result,
    isError,
  };
}

export function createMcpClient(options: McpClientOptions = {}): McpClient {
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const maxToolPages = Math.max(1, options.maxToolPages ?? DEFAULT_MAX_TOOL_PAGES);
  const sessions = new Map<string, SessionInfo>();
  const pendingSessions = new Map<string, Promise<SessionInfo>>();
  let requestId = 0;

  function nextId(): number {
    requestId += 1;
    return requestId;
  }

  function rememberSession(key: string, session: SessionInfo): void {
    sessions.delete(key);
    sessions.set(key, session);
    while (sessions.size > MAX_SESSION_CACHE) {
      const oldest = sessions.keys().next().value;
      if (oldest === undefined) break;
      sessions.delete(oldest);
    }
  }

  async function post(
    url: string,
    body: unknown,
    session?: SessionInfo,
  ): Promise<HttpResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (session?.sessionId) headers["Mcp-Session-Id"] = session.sessionId;
    if (session?.protocolVersion) headers["MCP-Protocol-Version"] = session.protocolVersion;

    let response: Response;
    let text: string;
    let sessionId: string | undefined;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      sessionId = response.headers.get("mcp-session-id") ?? session?.sessionId;
      text = await response.text();
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error(`MCP 请求超时（${formatTimeout(timeoutMs)} 秒）。`);
      }
      const code = safeNetworkCode(error);
      throw new Error(
        code
          ? `无法连接 MCP 服务（${code}）。`
          : "无法连接 MCP 服务，请检查网络和地址。",
      );
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      throw new McpHttpError(response.status, httpErrorMessage(response.status));
    }
    if (!text.trim()) return { json: null, sessionId };

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("text/event-stream")) {
      const payloads = parseSsePayloads(text);
      const id = isRecord(body) && typeof body.id === "number" ? body.id : undefined;
      return {
        json: id === undefined ? payloads[0] : pickResponse(payloads, id),
        sessionId,
      };
    }

    try {
      return { json: JSON.parse(text), sessionId };
    } catch {
      throw new Error("MCP 服务返回了无法解析的响应。");
    }
  }

  async function initializeSession(url: string): Promise<SessionInfo> {
    const id = nextId();
    const { json, sessionId } = await post(url, {
      jsonrpc: "2.0",
      id,
      method: "initialize",
      params: {
        protocolVersion: DEFAULT_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: CLIENT_NAME, version: CLIENT_VERSION },
      },
    });
    if (!isRecord(json)) throw new Error("MCP 初始化失败：响应为空。");
    if (isRecord(json.error)) {
      throw new Error(
        `MCP 初始化失败：${redactConnectionSecrets(
          String(json.error.message ?? "未知错误"),
          url,
        )}`,
      );
    }
    const result = isRecord(json.result) ? json.result : {};
    const serverInfo = isRecord(result.serverInfo) ? result.serverInfo : {};
    const session: SessionInfo = {
      sessionId,
      protocolVersion:
        typeof result.protocolVersion === "string"
          ? result.protocolVersion
          : DEFAULT_PROTOCOL_VERSION,
      serverName: typeof serverInfo.name === "string" ? serverInfo.name : undefined,
      serverVersion:
        typeof serverInfo.version === "string" ? serverInfo.version : undefined,
    };
    try {
      await post(url, { jsonrpc: "2.0", method: "notifications/initialized" }, session);
    } catch {
      // Some stateless MCP servers reject the notification; the request below still decides.
    }
    rememberSession(connectionCacheKey(url), session);
    return session;
  }

  async function openSession(url: string): Promise<SessionInfo> {
    const key = connectionCacheKey(url);
    const cached = sessions.get(key);
    if (cached) return cached;
    const pending = pendingSessions.get(key);
    if (pending) return pending;
    const created = initializeSession(url).finally(() => {
      if (pendingSessions.get(key) === created) pendingSessions.delete(key);
    });
    pendingSessions.set(key, created);
    return created;
  }

  async function sendRequest(
    url: string,
    session: SessionInfo,
    method: string,
    params: Record<string, unknown>,
  ): Promise<{ result: unknown; session: SessionInfo }> {
    const { json, sessionId } = await post(
      url,
      { jsonrpc: "2.0", id: nextId(), method, params },
      session,
    );
    if (!isRecord(json)) throw new Error(`MCP ${method} 响应为空。`);
    if (isRecord(json.error)) {
      const code = json.error.code;
      const message = redactConnectionSecrets(
        String(json.error.message ?? "未知错误"),
        url,
      );
      throw new Error(
        `MCP 错误${code === undefined ? "" : ` ${String(code)}`}：${message}`,
      );
    }
    const nextSession: SessionInfo = sessionId
      ? { ...session, sessionId }
      : session;
    const key = connectionCacheKey(url);
    const current = sessions.get(key);
    if (current === session || (current && current.sessionId === session.sessionId)) {
      rememberSession(key, nextSession);
    }
    return { result: json.result, session: nextSession };
  }

  async function request(
    url: string,
    method: string,
    params: Record<string, unknown>,
    requestOptions: { replayable: boolean },
  ): Promise<{ result: unknown; session: SessionInfo }> {
    const session = await openSession(url);
    try {
      return await sendRequest(url, session, method, params);
    } catch (error) {
      if (!(error instanceof McpHttpError) || (error.status !== 400 && error.status !== 404)) {
        throw error;
      }
      const key = connectionCacheKey(url);
      const current = sessions.get(key);
      if (current === session || current?.sessionId === session.sessionId) {
        sessions.delete(key);
      }
      if (!requestOptions.replayable) {
        // Never replay a write or tool call implicitly; the user decides whether to retry.
        throw new Error(`MCP 会话已失效，请重试（HTTP ${error.status}）。`);
      }
      const refreshed = await openSession(url);
      return sendRequest(url, refreshed, method, params);
    }
  }

  async function listTools(url: string): Promise<{
    tools: ToolDescriptor[];
    serverName?: string;
    serverVersion?: string;
    protocolVersion?: string;
  }> {
    const tools = new Map<string, ToolDescriptor>();
    let cursor: string | undefined;
    let session: SessionInfo | undefined;
    for (let page = 0; page < maxToolPages; page += 1) {
      const params: Record<string, unknown> = cursor ? { cursor } : {};
      const response = await request(url, "tools/list", params, { replayable: true });
      session = response.session;
      const result = response.result;
      if (!isRecord(result) || !Array.isArray(result.tools)) {
        throw new Error("MCP tools/list 返回结构异常。");
      }
      for (const raw of result.tools) {
        const tool = normalizeTool(raw);
        if (tool && !tools.has(tool.name)) tools.set(tool.name, tool);
      }
      const nextCursor =
        typeof result.nextCursor === "string" && result.nextCursor.trim() !== ""
          ? result.nextCursor
          : undefined;
      if (!nextCursor || nextCursor === cursor) break;
      cursor = nextCursor;
    }
    return {
      tools: [...tools.values()],
      serverName: session?.serverName,
      serverVersion: session?.serverVersion,
      protocolVersion: session?.protocolVersion,
    };
  }

  async function callTool(
    url: string,
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ data: unknown; isError: boolean; contentText?: string }> {
    const { result } = await request(
      url,
      "tools/call",
      { name, arguments: args },
      { replayable: false },
    );
    return parseToolContent(result, url);
  }

  return { listTools, callTool };
}

const defaultClient = createMcpClient();

export function listTools(url: string) {
  return defaultClient.listTools(url);
}

export function callTool(url: string, name: string, args: Record<string, unknown>) {
  return defaultClient.callTool(url, name, args);
}
