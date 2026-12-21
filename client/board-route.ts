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
