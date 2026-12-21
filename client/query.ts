import { useEffect, useState } from "react";

/**
 * Builds a cache scope from the Paseo host id and the settings revision.
 * Paseo shares one query client across hosts and surfaces, so this keeps
 * sidebar, popover, screen, and settings data isolated without ever putting
 * the configured MCP URL (which normally contains a token) in a query key.
 */
export function awScopeKey(hostId: string, settingsRevision: string): string {
  const host = hostId.trim() || "host";
  const revision = settingsRevision.trim() || "pending";
  return `${host}::${revision}`;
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

export interface SettingsRevisionLike {
  status: string;
  revision?: string;
}

export function settingsRevisionOf(settings: SettingsRevisionLike): string {
  if (settings.status === "ready" || settings.status === "invalid") {
    return settings.revision ?? "pending";
  }
  return settings.status;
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
