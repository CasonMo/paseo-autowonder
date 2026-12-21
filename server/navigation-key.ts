import type { z } from "zod";
import { navigationMemoryEntrySchema } from "../shared/contracts";
import { hashMcpUrl } from "./notification-store";

type NavigationMemoryEntry = z.infer<typeof navigationMemoryEntrySchema>;

export interface ConnectionKeySettingsState {
  status: "ready" | "invalid";
  revision: string;
  values?: {
    mcpUrl?: unknown;
    navigationMemory?: unknown;
  };
}

export type ConnectionKeyResponse =
  | { status: "ready"; revision: string; key: string; memory: NavigationMemoryEntry | null }
  | { status: "stale"; revision: string }
  | { status: "unconfigured"; revision: string };

/**
 * Stable, opaque key for host-scoped navigation memory. The key never exposes
 * the configured URL or token and stays identical across plugin reloads and
 * daemon restarts for the same host + trimmed MCP URL.
 */
export function navigationConnectionKey(hostId: string, mcpUrl: string): string {
  return hashMcpUrl(
    `autowonder:navigation:v1\0${hostId.trim()}\0${mcpUrl.trim()}`,
  );
}

/**
 * Builds the read-only RPC response for the connection key. The caller must
 * present the settings revision it observed; if the daemon has moved on, the
 * response is stale and no key or memory is returned.
 */
export function resolveConnectionKeyResponse(
  hostId: string,
  expectedRevision: string,
  state: ConnectionKeySettingsState,
): ConnectionKeyResponse {
  if (state.status !== "ready") {
    return { status: "unconfigured", revision: state.revision };
  }
  if (expectedRevision !== state.revision) {
    return { status: "stale", revision: state.revision };
  }
  const url =
    typeof state.values?.mcpUrl === "string" ? state.values.mcpUrl.trim() : "";
  if (!url) {
    return { status: "unconfigured", revision: state.revision };
  }
  const key = navigationConnectionKey(hostId, url);
  const memoryMap =
    typeof state.values?.navigationMemory === "object" &&
    state.values.navigationMemory !== null &&
    !Array.isArray(state.values.navigationMemory)
      ? (state.values.navigationMemory as Record<string, unknown>)
      : {};
  const parsedMemory = navigationMemoryEntrySchema.safeParse(memoryMap[key]);
  return {
    status: "ready",
    revision: state.revision,
    key,
    memory: parsedMemory.success ? parsedMemory.data : null,
  };
}
