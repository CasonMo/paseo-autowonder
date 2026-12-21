import { asNumber } from "./lib";

/**
 * Route identity for one deep link. `openAt` gives repeated clicks on the same
 * notification a fresh identity so the target can be opened again.
 */
export function boardRouteKey(params?: Record<string, string>): string | null {
  if (!params) return null;
  if (params.workitemId === undefined && params.workspaceId === undefined) return null;
  return `${params.workspaceId ?? ""}:${params.workitemId ?? ""}:${params.openAt ?? ""}`;
}

export function resolveBoardRoute(
  params: Record<string, string> | undefined,
  fallbackWorkspaceId: number | null,
): { workspaceId: number | null; workitemId: number | null } {
  const requestedWorkspace = asNumber(params?.workspaceId);
  const requestedWorkitem = asNumber(params?.workitemId);
  return {
    workspaceId: requestedWorkspace ?? fallbackWorkspaceId,
    workitemId: requestedWorkitem ?? null,
  };
}

export function isWorkspaceAvailable(
  projects: Record<string, unknown>[],
  workspaceId: number | null,
): boolean {
  if (workspaceId === null) return false;
  return projects.some((project) => asNumber(project.id) === workspaceId);
}

export type BoardRoutePlan =
  | { kind: "none" }
  | { kind: "wait" }
  | { kind: "select-workspace"; workspaceId: number }
  | { kind: "open"; workspaceId: number; workitemId: number }
  | { kind: "invalid"; workspaceId: number; workitemId: number | null };

/**
 * Decides what a deep link should do for the current workspace list.
 *
 * A workitem-only link needs the selected workspace as its fallback. On cold
 * start that selection has not happened yet, so the route must stay
 * unconsumed ("wait") until a fallback exists instead of being dropped while
 * workspaceId is still null. A workspace that vanished invalidates the link.
 */
export function planBoardRoute(
  params: Record<string, string> | undefined,
  projects: Record<string, unknown>[],
  fallbackWorkspaceId: number | null,
): BoardRoutePlan {
  if (!boardRouteKey(params)) return { kind: "none" };
  const requestedWorkspace = asNumber(params?.workspaceId);
  const requestedWorkitem = asNumber(params?.workitemId);
  if (
    requestedWorkspace === undefined &&
    requestedWorkitem !== null &&
    fallbackWorkspaceId === null
  ) {
    return { kind: "wait" };
  }

  const { workspaceId: targetWorkspace, workitemId: targetWorkitem } = resolveBoardRoute(
    params,
    fallbackWorkspaceId,
  );
  if (targetWorkspace !== null && !isWorkspaceAvailable(projects, targetWorkspace)) {
    return { kind: "invalid", workspaceId: targetWorkspace, workitemId: targetWorkitem };
  }
  if (targetWorkspace === null) return { kind: "none" };
  if (targetWorkitem !== null) {
    return { kind: "open", workspaceId: targetWorkspace, workitemId: targetWorkitem };
  }
  if (requestedWorkspace !== undefined) {
    return { kind: "select-workspace", workspaceId: targetWorkspace };
  }
  return { kind: "none" };
}
