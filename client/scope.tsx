import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { awKey } from "./query";

export interface AwScopeValue {
  /** Opaque cache scope derived from host id and the active MCP connection. */
  readonly scope: string;
  /** Paseo host this surface belongs to. */
  readonly hostId: string;
  /** Active AutoWonder workspace, or null while loading/unselected. */
  readonly workspaceId: number | null;
}

const AwScopeContext = createContext<AwScopeValue>({
  scope: "host::pending",
  hostId: "",
  workspaceId: null,
});

export function AwScopeProvider({
  scope,
  hostId,
  workspaceId,
  children,
}: AwScopeValue & { children: ReactNode }) {
  const value = useMemo<AwScopeValue>(
    () => ({ scope, hostId, workspaceId }),
    [scope, hostId, workspaceId],
  );
  return <AwScopeContext.Provider value={value}>{children}</AwScopeContext.Provider>;
}

export function useAwScope(): AwScopeValue {
  return useContext(AwScopeContext);
}

/**
 * Invalidates only the active connection scope, optionally narrowed to a
 * workspace or feature prefix. Other hosts, connections, and workspaces keep
 * their cached data.
 */
export function useAwInvalidate(): (...parts: unknown[]) => Promise<void> {
  const queryClient = useQueryClient();
  const { scope } = useAwScope();
  return useMemo(
    () => (...parts: unknown[]) =>
      queryClient.invalidateQueries({
        queryKey: parts.length > 0 ? awKey(scope, ...parts) : ["aw", scope],
      }),
    [queryClient, scope],
  );
}

/**
 * Invalidates only the active workspace inside the active connection scope.
 * Sub-page mutations use this instead of refreshing every workspace.
 */
export function useWorkspaceInvalidate(
  workspaceId: number | null,
): (...parts: unknown[]) => Promise<void> {
  const queryClient = useQueryClient();
  const { scope } = useAwScope();
  return useMemo(
    () => (...parts: unknown[]) => {
      if (workspaceId === null) return Promise.resolve();
      return queryClient.invalidateQueries({
        queryKey: parts.length > 0 ? awKey(scope, workspaceId, ...parts) : awKey(scope, workspaceId),
      });
    },
    [queryClient, scope, workspaceId],
  );
}
