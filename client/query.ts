import { useEffect, useState } from "react";

/**
 * Paseo shares one query client across hosts and surfaces. A cache scope is
 * therefore isolated per Paseo host and active MCP connection, while ordinary
 * preference saves (locale, radar, polling, CLI consent, web URL) keep the
 * scope stable so the workbench does not reset or refetch unrelated data.
 *
 * Only the current MCP URL per host is kept in memory for change detection;
 * switching connections replaces it, so historical URLs are not retained.
 * Scopes and query keys carry an opaque settings revision captured when the
 * connection was established: neither the URL nor a derived URL fingerprint
 * ever enters a query key.
 */
export interface ConnectionSettingsLike {
  status: string;
  revision?: string;
  values?: { mcpUrl?: string };
}

interface CurrentConnection {
  url: string;
  scope: string;
}

const currentConnections = new Map<string, CurrentConnection>();

export function awConnectionScope(
  hostId: string,
  settings: ConnectionSettingsLike,
): string {
  const host = hostId.trim() || "host";
  if (settings.status !== "ready") {
    currentConnections.delete(host);
    return `${host}::state:${settings.status}`;
  }
  const url = (settings.values?.mcpUrl ?? "").trim();
  if (!url) {
    currentConnections.delete(host);
    return `${host}::state:unconfigured`;
  }
  const revision = (settings.revision ?? "").trim();
  if (!revision) return `${host}::state:pending`;
  const existing = currentConnections.get(host);
  if (existing && existing.url === url) return existing.scope;
  const scope = `${host}::conn:${revision}`;
  currentConnections.set(host, { url, scope });
  return scope;
}

export type AwQueryKey = readonly ["aw", string, ...unknown[]];

export function awKey(scope: string, ...parts: unknown[]): AwQueryKey {
  return ["aw", scope, ...parts] as const;
}

export function changesKey(scope: string): AwQueryKey {
  return awKey(scope, "changes");
}

export type OptionListKind = "agents" | "squads" | "sdlcs" | "repos";

/** Shared option-list cache so toolbar forms, filters, and detail views reuse one request. */
export function optionsKey(
  scope: string,
  workspaceId: number | undefined,
  kind: OptionListKind,
): AwQueryKey {
  return awKey(scope, workspaceId, `options-${kind}`);
}

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    if (delayMs <= 0) {
      setDebounced(value);
      return;
    }
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
