import {
  applyNavigationMemoryEntry,
  navigationEntriesEqual,
  readNavigationMemoryEntry,
  type NavigationMemoryEntry,
} from "./navigation-memory";

export const MAX_SETTINGS_WRITE_ATTEMPTS = 4;
export const NAVIGATION_COALESCE_MS = 150;

export interface SettingsSnapshot {
  revision: string;
  values: Record<string, unknown>;
}

export type SettingsReadResult =
  | { status: "ready"; revision: string; values: Record<string, unknown> }
  | { status: "invalid"; revision: string; error: string };

export type SettingsWriteResult =
  | { status: "saved"; revision: string; values: Record<string, unknown> }
  | { status: "conflict"; error: string }
  | { status: "invalid"; error: string };

export interface SettingsTransport {
  read(): Promise<SettingsReadResult>;
  write(input: { revision: string; values: Record<string, unknown> }): Promise<SettingsWriteResult>;
}

export interface SettingsWriteOutcome {
  ok: boolean;
  skipped: boolean;
  revision?: string;
  values?: Record<string, unknown>;
  error?: string;
}

type SettingsApply = (
  latest: Record<string, unknown>,
  revision: string,
) => Record<string, unknown> | null;

interface PendingNavigationWrite {
  connectionKey: string;
  entry: NavigationMemoryEntry;
  mode: "select" | "repair";
  expectedEntry: NavigationMemoryEntry | null;
  base?: SettingsSnapshot;
  transport: SettingsTransport;
}

interface HostSyncState {
  chain: Promise<unknown>;
  pendingNavigation: Map<string, PendingNavigationWrite>;
  inFlightNavigation: Map<string, NavigationMemoryEntry>;
  navTimer: ReturnType<typeof setTimeout> | null;
  navPromise: Promise<void> | null;
  navRun: (() => void) | null;
  navBurstUntil: number;
}

const hostStates = new Map<string, HostSyncState>();

function hostState(hostId: string): HostSyncState {
  const key = hostId.trim() || "host";
  let state = hostStates.get(key);
  if (!state) {
    state = {
      chain: Promise.resolve(),
      pendingNavigation: new Map(),
      inFlightNavigation: new Map(),
      navTimer: null,
      navPromise: null,
      navRun: null,
      navBurstUntil: 0,
    };
    hostStates.set(key, state);
  }
  return state;
}

function enqueue<T>(state: HostSyncState, task: () => Promise<T>): Promise<T> {
  const run = state.chain.then(task, task);
  state.chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function writeWithRetry(
  transport: SettingsTransport,
  base: SettingsSnapshot | undefined,
  apply: SettingsApply,
): Promise<SettingsWriteOutcome> {
  let latest = base;
  for (let attempt = 0; attempt < MAX_SETTINGS_WRITE_ATTEMPTS; attempt += 1) {
    if (!latest) {
      let read: SettingsReadResult;
      try {
        read = await transport.read();
      } catch (error) {
        return { ok: false, skipped: false, error: messageOf(error) };
      }
      if (read.status !== "ready") {
        return { ok: false, skipped: false, error: read.error };
      }
      latest = { revision: read.revision, values: read.values };
    }

    const nextValues = apply(latest.values, latest.revision);
    if (nextValues === null) {
      return {
        ok: true,
        skipped: true,
        revision: latest.revision,
        values: latest.values,
      };
    }

    let result: SettingsWriteResult;
    try {
      result = await transport.write({
        revision: latest.revision,
        values: nextValues,
      });
    } catch (error) {
      return { ok: false, skipped: false, error: messageOf(error) };
    }
    if (result.status === "saved") {
      return {
        ok: true,
        skipped: false,
        revision: result.revision,
        values: result.values,
      };
    }
    if (result.status === "invalid") {
      return { ok: false, skipped: false, error: result.error };
    }

    // Optimistic revision conflicted: read the latest document, re-apply the
    // mutation on top of it and retry a bounded number of times.
    let read: SettingsReadResult;
    try {
      read = await transport.read();
    } catch (error) {
      return { ok: false, skipped: false, error: messageOf(error) };
    }
    if (read.status !== "ready") {
      return { ok: false, skipped: false, error: read.error };
    }
    latest = { revision: read.revision, values: read.values };
  }
  return { ok: false, skipped: false };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface SettingsPatchRequest {
  hostId: string;
  transport: SettingsTransport;
  patch:
    | Record<string, unknown>
    | ((latest: Record<string, unknown>) => Record<string, unknown> | null);
  base?: SettingsSnapshot;
}

/** Serializes a partial settings save on top of the latest host document. */
export function enqueueSettingsPatch(
  request: SettingsPatchRequest,
): Promise<SettingsWriteOutcome> {
  const state = hostState(request.hostId);
  return enqueue(state, () =>
    writeWithRetry(request.transport, request.base, (latest) => {
      const patch =
        typeof request.patch === "function" ? request.patch(latest) : request.patch;
      if (patch === null) return null;
      return { ...latest, ...patch };
    }),
  );
}

export interface NavigationMemoryWriteRequest {
  hostId: string;
  transport: SettingsTransport;
  connectionKey: string;
  entry: NavigationMemoryEntry;
  mode: "select" | "repair";
  expectedEntry?: NavigationMemoryEntry | null;
  base?: SettingsSnapshot;
}

function applyNavigationWrite(
  latest: Record<string, unknown>,
  pending: PendingNavigationWrite,
): Record<string, unknown> | null {
  const current = readNavigationMemoryEntry(
    latest.navigationMemory,
    pending.connectionKey,
  );
  if (pending.mode === "repair") {
    if (navigationEntriesEqual(current, pending.entry)) return null;
    if (!navigationEntriesEqual(current, pending.expectedEntry)) return null;
  }
  return applyNavigationMemoryEntry(latest, pending.connectionKey, pending.entry);
}

function startNavigationDrain(
  state: HostSyncState,
  immediate: boolean,
): Promise<void> {
  if (state.navPromise) return state.navPromise;
  let resolveDrain!: () => void;
  const promise = new Promise<void>((resolve) => {
    resolveDrain = resolve;
  });
  state.navPromise = promise;
  const run = () => {
    state.navTimer = null;
    state.navRun = null;
    const drain = enqueue(state, async () => {
      let drainBase: SettingsSnapshot | undefined;
      while (state.pendingNavigation.size > 0) {
        const next = state.pendingNavigation.entries().next();
        if (next.done) break;
        const [connectionKey, pending] = next.value;
        state.pendingNavigation.delete(connectionKey);
        state.inFlightNavigation.set(connectionKey, pending.entry);
        try {
          const outcome = await writeWithRetry(
            pending.transport,
            drainBase ?? pending.base,
            (latest) => applyNavigationWrite(latest, pending),
          );
          if (outcome.ok && outcome.revision !== undefined && outcome.values) {
            drainBase = { revision: outcome.revision, values: outcome.values };
          }
        } finally {
          state.inFlightNavigation.delete(connectionKey);
        }
      }
    });
    const finish = () => {
      state.navPromise = null;
      resolveDrain();
      if (state.pendingNavigation.size > 0) {
        void startNavigationDrain(state, true);
      }
    };
    void drain.then(finish, finish);
  };
  const now = Date.now();
  if (immediate || now >= state.navBurstUntil) {
    state.navBurstUntil = now + NAVIGATION_COALESCE_MS;
    run();
  } else {
    // Only selections that follow a recent write within the short window are
    // delayed; the first selection after idle is written immediately.
    state.navRun = run;
    state.navTimer = setTimeout(run, state.navBurstUntil - now);
  }
  return promise;
}

/**
 * Persists the latest navigation selection for one connection. Rapid changes
 * coalesce per connection (last selection wins), remain serialized with other
 * settings writers for the host, and continue flushing after unmount.
 */
export function queueNavigationMemory(
  request: NavigationMemoryWriteRequest,
): Promise<void> {
  const state = hostState(request.hostId);
  state.pendingNavigation.set(request.connectionKey, {
    connectionKey: request.connectionKey,
    entry: request.entry,
    mode: request.mode,
    expectedEntry: request.expectedEntry ?? null,
    base: request.base,
    transport: request.transport,
  });
  return startNavigationDrain(state, false);
}

/** Flush a trailing coalesced selection immediately (e.g. when leaving the view). */
export function flushNavigationMemory(hostId: string): void {
  const state = hostStates.get(hostId.trim() || "host");
  if (!state?.navTimer || !state.navRun) return;
  clearTimeout(state.navTimer);
  state.navTimer = null;
  const run = state.navRun;
  state.navRun = null;
  run();
}

/** Latest locally queued or in-flight selection for immediate re-entry. */
export function pendingNavigationEntry(
  hostId: string,
  connectionKey: string,
): NavigationMemoryEntry | null {
  const state = hostStates.get(hostId.trim() || "host");
  if (!state) return null;
  return (
    state.pendingNavigation.get(connectionKey)?.entry ??
    state.inFlightNavigation.get(connectionKey) ??
    null
  );
}

export async function whenHostSettingsIdle(hostId: string): Promise<void> {
  const state = hostStates.get(hostId.trim() || "host");
  if (!state) return;
  while (state.navPromise || state.pendingNavigation.size > 0) {
    if (!state.navPromise) startNavigationDrain(state, true);
    await state.navPromise;
  }
  await state.chain.then(() => undefined);
}

export function resetSettingsSyncForTests(): void {
  for (const state of hostStates.values()) {
    if (state.navTimer) clearTimeout(state.navTimer);
  }
  hostStates.clear();
}
