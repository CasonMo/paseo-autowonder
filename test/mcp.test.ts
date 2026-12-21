import assert from "node:assert/strict";
import test from "node:test";
import { createMcpClient } from "../server/mcp";

interface FakeResponseInit {
  status?: number;
  headers?: Record<string, string>;
  body?: unknown;
  rawText?: string;
}

function fakeResponse(init: FakeResponseInit = {}): Response {
  const status = init.status ?? 200;
  const headers = new Map<string, string>([
    ["content-type", "application/json"],
    ...Object.entries(init.headers ?? {}).map(([key, value]) => [
      key.toLowerCase(),
      value,
    ] as [string, string]),
  ]);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers.get(name.toLowerCase()) ?? null },
    text: async () =>
      init.rawText !== undefined
        ? init.rawText
        : JSON.stringify(init.body ?? {}),
  } as unknown as Response;
}

function rpcResult(id: number, result: unknown): unknown {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: number, message: string): unknown {
  return { jsonrpc: "2.0", id, error: { code: -32000, message } };
}

function parseBody(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
}

test("concurrent requests share one initialization and wait for initialization notification", async () => {
  const events: string[] = [];
  let initializeCount = 0;
  let notificationCount = 0;
  let listCount = 0;
  const gate = { release: () => {} };
  const notificationGate = new Promise<void>((resolve) => {
    gate.release = resolve;
  });
  const client = createMcpClient({
    fetchImpl: async (_url, init) => {
      const body = parseBody(init);
      const method = String(body.method ?? "");
      if (method === "initialize") {
        initializeCount += 1;
        events.push("initialize");
        return fakeResponse({
          headers: { "mcp-session-id": "session-1" },
          body: rpcResult(Number(body.id), {
            protocolVersion: "2025-06-18",
            serverInfo: { name: "Demo", version: "1.0.0" },
          }),
        });
      }
      if (method === "notifications/initialized") {
        notificationCount += 1;
        events.push("notification-start");
        await notificationGate;
        events.push("notification-end");
        return fakeResponse({ body: {} });
      }
      if (method === "tools/list") {
        listCount += 1;
        events.push("tools-list");
        return fakeResponse({
          body: rpcResult(Number(body.id), {
            tools: [{ name: "autowonder.ping", description: "Ping", inputSchema: {} }],
          }),
        });
      }
      return fakeResponse({ status: 404, body: {} });
    },
  });

  const first = client.listTools("https://example.test/mcp");
  await new Promise((resolve) => setTimeout(resolve, 0));
  const second = client.listTools("https://example.test/mcp");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(initializeCount, 1);
  assert.equal(notificationCount, 1);
  assert.equal(listCount, 0);

  gate.release();
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.equal(firstResult.tools[0]?.name, "autowonder.ping");
  assert.equal(secondResult.tools[0]?.name, "autowonder.ping");
  assert.equal(initializeCount, 1);
  assert.equal(notificationCount, 1);
  assert.equal(listCount, 2);
  assert.ok(events.indexOf("tools-list") > events.indexOf("notification-end"));
});

test("tools/list follows cursors, deduplicates tools and parses SSE responses", async () => {
  const cursors: unknown[] = [];
  const client = createMcpClient({
    fetchImpl: async (_url, init) => {
      const body = parseBody(init);
      const method = String(body.method ?? "");
      if (method === "initialize") {
        return fakeResponse({
          headers: { "mcp-session-id": "session-1" },
          body: rpcResult(Number(body.id), {
            protocolVersion: "2025-06-18",
            serverInfo: { name: "Demo", version: "1.0.0" },
          }),
        });
      }
      if (method === "notifications/initialized") return fakeResponse({ body: {} });
      if (method === "tools/list") {
        const params = (body.params ?? {}) as Record<string, unknown>;
        cursors.push(params.cursor);
        if (!params.cursor) {
          return fakeResponse({
            body: rpcResult(Number(body.id), {
              tools: [{ name: "autowonder.a", description: "A", inputSchema: {} }],
              nextCursor: "page-2",
            }),
          });
        }
        const payload = rpcResult(Number(body.id), {
          tools: [
            { name: "autowonder.b", description: "B", inputSchema: {} },
            { name: "autowonder.a", description: "A again", inputSchema: {} },
          ],
        });
        return fakeResponse({
          headers: { "content-type": "text/event-stream" },
          rawText: `event: message\ndata: ${JSON.stringify(payload)}\n\n`,
        });
      }
      return fakeResponse({ status: 404, body: {} });
    },
  });

  const result = await client.listTools("https://example.test/mcp");
  assert.deepEqual(
    result.tools.map((tool) => tool.name),
    ["autowonder.a", "autowonder.b"],
  );
  assert.deepEqual(cursors, [undefined, "page-2"]);
  assert.equal(result.serverName, "Demo");
});

test("connection URL and tokens are redacted from JSON-RPC and tool errors", async () => {
  const url = "https://example.test/api/mcp/secret-token-value/";
  const client = createMcpClient({
    fetchImpl: async (_url, init) => {
      const body = parseBody(init);
      const method = String(body.method ?? "");
      if (method === "initialize") {
        return fakeResponse({
          headers: { "mcp-session-id": "session-1" },
          body: rpcResult(Number(body.id), {
            protocolVersion: "2025-06-18",
            serverInfo: { name: "Demo", version: "1.0.0" },
          }),
        });
      }
      if (method === "notifications/initialized") return fakeResponse({ body: {} });
      if (method === "tools/list") {
        return fakeResponse({
          body: rpcError(Number(body.id), `invalid token for ${url}`),
        });
      }
      if (method === "tools/call") {
        return fakeResponse({
          body: rpcResult(Number(body.id), {
            isError: true,
            content: [
              { type: "text", text: `request to ${url} failed with secret-token-value` },
            ],
          }),
        });
      }
      return fakeResponse({ status: 404, body: {} });
    },
  });

  await assert.rejects(
    () => client.listTools(url),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      assert.equal(message.includes("secret-token-value"), false);
      assert.equal(message.includes("/api/mcp/"), false);
      assert.match(message, /\*\*\*/);
      return true;
    },
  );

  const result = await client.callTool(url, "autowonder.demo", {});
  assert.equal(result.isError, true);
  assert.equal((result.contentText ?? "").includes("secret-token-value"), false);
  assert.match(result.contentText ?? "", /\*\*\*/);
});

test("tools/call session expiry is not replayed implicitly, while tools/list reconnects", async () => {
  let initializeCount = 0;
  let callCount = 0;
  const client = createMcpClient({
    fetchImpl: async (_url, init) => {
      const body = parseBody(init);
      const method = String(body.method ?? "");
      if (method === "initialize") {
        initializeCount += 1;
        return fakeResponse({
          headers: { "mcp-session-id": `session-${initializeCount}` },
          body: rpcResult(Number(body.id), {
            protocolVersion: "2025-06-18",
            serverInfo: { name: "Demo", version: "1.0.0" },
          }),
        });
      }
      if (method === "notifications/initialized") return fakeResponse({ body: {} });
      if (method === "tools/call") {
        callCount += 1;
        return fakeResponse({ status: 404, body: {} });
      }
      return fakeResponse({ status: 404, body: {} });
    },
  });

  await assert.rejects(
    () => client.callTool("https://example.test/mcp", "autowonder.update_workitem", { id: 1 }),
    /会话已失效/,
  );
  assert.equal(callCount, 1);
  assert.equal(initializeCount, 1);

  let listCount = 0;
  let listInitializeCount = 0;
  const listClient = createMcpClient({
    fetchImpl: async (_url, init) => {
      const body = parseBody(init);
      const method = String(body.method ?? "");
      if (method === "initialize") {
        listInitializeCount += 1;
        return fakeResponse({
          headers: { "mcp-session-id": `session-${listInitializeCount}` },
          body: rpcResult(Number(body.id), {
            protocolVersion: "2025-06-18",
            serverInfo: { name: "Demo", version: "1.0.0" },
          }),
        });
      }
      if (method === "notifications/initialized") return fakeResponse({ body: {} });
      if (method === "tools/list") {
        listCount += 1;
        if (listCount === 1) return fakeResponse({ status: 404, body: {} });
        return fakeResponse({
          body: rpcResult(Number(body.id), {
            tools: [{ name: "autowonder.a", description: "", inputSchema: {} }],
          }),
        });
      }
      return fakeResponse({ status: 404, body: {} });
    },
  });

  const result = await listClient.listTools("https://example.test/mcp");
  assert.equal(result.tools.length, 1);
  assert.equal(listCount, 2);
  assert.equal(listInitializeCount, 2);
});

test("initialization failures are not cached and can be retried", async () => {
  let initializeCount = 0;
  const client = createMcpClient({
    fetchImpl: async (_url, init) => {
      const body = parseBody(init);
      const method = String(body.method ?? "");
      if (method === "initialize") {
        initializeCount += 1;
        if (initializeCount === 1) {
          return fakeResponse({ body: rpcError(Number(body.id), "temporary failure") });
        }
        return fakeResponse({
          headers: { "mcp-session-id": "session-1" },
          body: rpcResult(Number(body.id), {
            protocolVersion: "2025-06-18",
            serverInfo: { name: "Demo", version: "1.0.0" },
          }),
        });
      }
      if (method === "notifications/initialized") return fakeResponse({ body: {} });
      if (method === "tools/list") {
        return fakeResponse({
          body: rpcResult(Number(body.id), {
            tools: [{ name: "autowonder.a", description: "", inputSchema: {} }],
          }),
        });
      }
      return fakeResponse({ status: 404, body: {} });
    },
  });

  await assert.rejects(() => client.listTools("https://example.test/mcp"), /初始化失败/);
  const result = await client.listTools("https://example.test/mcp");
  assert.equal(result.tools.length, 1);
  assert.equal(initializeCount, 2);
});

test("requests abort after the configured timeout", async () => {
  const client = createMcpClient({
    timeoutMs: 20,
    fetchImpl: async (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      }),
  });
  await assert.rejects(() => client.listTools("https://example.test/mcp"), /超时/);
});
