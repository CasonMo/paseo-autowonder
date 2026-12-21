import { asNumber } from "./lib";
import { DEFAULT_SECTION, isSectionId, resolveSectionParam } from "./navigation";

export interface NavigationMemoryEntry {
  workspaceId: number;
  section: string;
}

export type NavigationRepairPlan = {
  entry: NavigationMemoryEntry;
  /** Entry observed before repair; used to avoid overwriting a newer choice. */
  expected: NavigationMemoryEntry | null;
};

export type InitialWorkspacePlan =
  | { status: "wait"; workspaceId: null; source: null }
  | { status: "empty"; workspaceId: null; source: null }
  | {
      status: "ready";
      workspaceId: number;
      source: "params" | "memory" | "fallback" | "first";
      repair?: NavigationRepairPlan;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWorkspaceId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function normalizeNavigationEntry(value: unknown): NavigationMemoryEntry | null {
  if (!isRecord(value)) return null;
  if (!isWorkspaceId(value.workspaceId)) return null;
  if (typeof value.section !== "string" || !isSectionId(value.section)) return null;
  return { workspaceId: value.workspaceId, section: value.section };
}

/** Unknown pages and malformed entries are ignored without invalidating settings. */
export function normalizeNavigationMemory(
  value: unknown,
): Record<string, NavigationMemoryEntry> {
  if (!isRecord(value)) return {};
  const result: Record<string, NavigationMemoryEntry> = {};
  for (const [connectionKey, raw] of Object.entries(value)) {
    if (!connectionKey) continue;
    const entry = normalizeNavigationEntry(raw);
    if (entry) result[connectionKey] = entry;
  }
  return result;
}

export function readNavigationMemoryEntry(
  rawSettingsValue: unknown,
  connectionKey: string | null,
): NavigationMemoryEntry | null {
  if (!connectionKey) return null;
  return normalizeNavigationMemory(rawSettingsValue)[connectionKey] ?? null;
}

export function navigationEntriesEqual(
  left: NavigationMemoryEntry | null,
  right: NavigationMemoryEntry | null,
): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return left.workspaceId === right.workspaceId && left.section === right.section;
}

/** Merges one connection entry while preserving every other stored field. */
export function applyNavigationMemoryEntry(
  values: Record<string, unknown>,
  connectionKey: string,
  entry: NavigationMemoryEntry,
): Record<string, unknown> {
  const current = isRecord(values.navigationMemory) ? values.navigationMemory : {};
  return {
    ...values,
    navigationMemory: {
      ...current,
      [connectionKey]: { workspaceId: entry.workspaceId, section: entry.section },
    },
  };
}

export function resolveInitialSection(
  params: Record<string, string> | undefined,
  memory: NavigationMemoryEntry | null,
): string {
  return resolveSectionParam(params?.section) ?? memory?.section ?? DEFAULT_SECTION;
}

/**
 * Selects the first memory value for a freshly resolved connection. Locally
 * queued choices win; otherwise the server's revision-matched memory is used
 * unless the settings snapshot already moved ahead of the RPC response.
 */
export function chooseInitialNavigationMemory(input: {
  pending: NavigationMemoryEntry | null;
  server: NavigationMemoryEntry | null;
  serverRevision: string;
  currentRevision: string;
  current: NavigationMemoryEntry | null;
}): NavigationMemoryEntry | null {
  if (input.pending) return input.pending;
  if (input.serverRevision === input.currentRevision) return input.server;
  return input.current ?? input.server;
}

function validProjectIds(projects: Record<string, unknown>[]): number[] {
  const ids: number[] = [];
  for (const project of projects) {
    const id = asNumber(project.id);
    if (id !== undefined && Number.isSafeInteger(id) && id > 0 && !ids.includes(id)) {
      ids.push(id);
    }
  }
  return ids;
}

/**
 * Chooses the initial workspace once the project list is authoritative.
 *
 * - A valid explicit deep-link workspace wins field-by-field.
 * - Otherwise the remembered workspace is restored when still available.
 * - A remembered workspace that vanished or lost access falls back to the
 *   first valid project and schedules a memory repair.
 * - Loading, error and empty project states never select or rewrite anything.
 */
export function planInitialWorkspace(
  params: Record<string, string> | undefined,
  memory: NavigationMemoryEntry | null,
  projects: Record<string, unknown>[],
  projectsReady: boolean,
): InitialWorkspacePlan {
  if (!projectsReady) return { status: "wait", workspaceId: null, source: null };
  const ids = validProjectIds(projects);
  if (ids.length === 0) return { status: "empty", workspaceId: null, source: null };

  const section = resolveInitialSection(params, memory);
  const explicitWorkspace = asNumber(params?.workspaceId);
  if (
    explicitWorkspace !== undefined &&
    Number.isSafeInteger(explicitWorkspace) &&
    ids.includes(explicitWorkspace)
  ) {
    return {
      status: "ready",
      workspaceId: explicitWorkspace,
      source: "params",
    };
  }

  if (memory) {
    if (ids.includes(memory.workspaceId)) {
      return {
        status: "ready",
        workspaceId: memory.workspaceId,
        source: "memory",
      };
    }
    return {
      status: "ready",
      workspaceId: ids[0],
      source: "fallback",
      repair: {
        entry: { workspaceId: ids[0], section },
        expected: memory,
      },
    };
  }

  return { status: "ready", workspaceId: ids[0], source: "first" };
}

/** Plans a fallback when the active workspace disappears after initialization. */
export function planWorkspaceFallback(
  current: NavigationMemoryEntry | null,
  section: string,
  projects: Record<string, unknown>[],
): InitialWorkspacePlan {
  return planInitialWorkspace(undefined, current ? { ...current, section } : null, projects, true);
}
