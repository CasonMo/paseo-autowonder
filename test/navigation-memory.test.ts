import assert from "node:assert/strict";
import test from "node:test";
import { planBoardRoute } from "../client/board-route";
import {
  chooseInitialNavigationMemory,
  locationEquals,
  normalizeNavigationMemory,
  planInitialWorkspace,
  readNavigationMemoryEntry,
  resolveInitialSection,
} from "../client/navigation-memory";

const projects = [
  { id: 2, name: "Alpha" },
  { id: 4, name: "Beta" },
];

test("malformed and unknown navigation entries are ignored safely", () => {
  const normalized = normalizeNavigationMemory({
    good: { workspaceId: 4, section: "skills" },
    unknown: { workspaceId: 2, section: "missing-page" },
    badWorkspace: { workspaceId: "2", section: "tools" },
    empty: {},
    list: [],
  });
  assert.deepEqual(normalized, {
    good: { workspaceId: 4, section: "skills" },
  });
  assert.equal(readNavigationMemoryEntry({ good: { workspaceId: 4, section: "skills" } }, "good")?.workspaceId, 4);
  assert.equal(readNavigationMemoryEntry({}, "good"), null);
  assert.equal(readNavigationMemoryEntry({ good: { workspaceId: 4, section: "skills" } }, null), null);
});

test("section resolution gives explicit legal params priority over memory field-by-field", () => {
  const memory = { workspaceId: 2, section: "overview" };
  assert.equal(resolveInitialSection({ section: "skills" }, memory), "skills");
  assert.equal(resolveInitialSection({ section: "unknown" }, memory), "overview");
  assert.equal(resolveInitialSection({}, memory), "overview");
  assert.equal(resolveInitialSection({}, null), "workitems");
});

test("initial workspace prefers explicit links, then valid memory, then fallback repair", () => {
  const memory = { workspaceId: 4, section: "overview" };
  assert.deepEqual(
    planInitialWorkspace({ workspaceId: "2", section: "tools" }, memory, projects, true),
    { status: "ready", workspaceId: 2, source: "params" },
  );
  assert.deepEqual(
    planInitialWorkspace({ section: "skills" }, memory, projects, true),
    { status: "ready", workspaceId: 4, source: "memory" },
  );
  assert.deepEqual(
    planInitialWorkspace(
      { section: "tools" },
      { workspaceId: 99, section: "overview" },
      projects,
      true,
    ),
    {
      status: "ready",
      workspaceId: 2,
      source: "fallback",
      repair: {
        entry: { workspaceId: 2, section: "tools" },
        expected: { workspaceId: 99, section: "overview" },
      },
    },
  );
  assert.deepEqual(
    planInitialWorkspace({}, null, projects, true),
    { status: "ready", workspaceId: 2, source: "first" },
  );
});

test("unauthorized explicit workspaces never get selected for rendering", () => {
  const memory = { workspaceId: 4, section: "overview" };
  const invalidLink = { workspaceId: "99", workitemId: "7" };
  const withMemory = planInitialWorkspace(invalidLink, memory, projects, true);
  assert.deepEqual(withMemory, {
    status: "ready",
    workspaceId: 4,
    source: "memory",
  });
  assert.deepEqual(planBoardRoute(invalidLink, projects, withMemory.workspaceId), {
    kind: "invalid",
    workspaceId: 99,
    workitemId: 7,
  });

  const withoutMemory = planInitialWorkspace(invalidLink, null, projects, true);
  assert.deepEqual(withoutMemory, {
    status: "ready",
    workspaceId: 2,
    source: "first",
  });
});

test("loading, empty and errored project states wait without rewriting memory", () => {
  const memory = { workspaceId: 2, section: "overview" };
  assert.deepEqual(planInitialWorkspace({}, memory, projects, false), {
    status: "wait",
    workspaceId: null,
    source: null,
  });
  assert.deepEqual(planInitialWorkspace({}, memory, [], true), {
    status: "empty",
    workspaceId: null,
    source: null,
  });
});

test("A to B to A connection memory restores each connection independently", () => {
  const raw = {
    "conn-a": { workspaceId: 2, section: "overview" },
    "conn-b": { workspaceId: 4, section: "skills" },
  };
  assert.deepEqual(readNavigationMemoryEntry(raw, "conn-a"), {
    workspaceId: 2,
    section: "overview",
  });
  assert.deepEqual(readNavigationMemoryEntry(raw, "conn-b"), {
    workspaceId: 4,
    section: "skills",
  });
  assert.deepEqual(readNavigationMemoryEntry(raw, "conn-a"), {
    workspaceId: 2,
    section: "overview",
  });
});

test("workitem-only deep links open inside the restored workspace", () => {
  const memory = { workspaceId: 4, section: "overview" };
  const plan = planInitialWorkspace(
    { section: "workitems", workitemId: "7" },
    memory,
    projects,
    true,
  );
  assert.equal(plan.status, "ready");
  assert.deepEqual(
    planBoardRoute({ section: "workitems", workitemId: "7" }, projects, plan.workspaceId),
    { kind: "open", workspaceId: 4, workitemId: 7 },
  );
});

test("initial memory prefers local pending, then revision-matched server memory", () => {
  const pending = { workspaceId: 2, section: "overview" };
  const server = { workspaceId: 4, section: "skills" };
  const current = { workspaceId: 2, section: "tools" };
  assert.deepEqual(
    chooseInitialNavigationMemory({
      pending,
      server,
      serverRevision: "rev-1",
      currentRevision: "rev-1",
      current,
    }),
    pending,
  );
  assert.deepEqual(
    chooseInitialNavigationMemory({
      pending: null,
      server,
      serverRevision: "rev-1",
      currentRevision: "rev-1",
      current,
    }),
    server,
  );
  assert.deepEqual(
    chooseInitialNavigationMemory({
      pending: null,
      server,
      serverRevision: "rev-1",
      currentRevision: "rev-2",
      current,
    }),
    current,
  );
  assert.deepEqual(
    chooseInitialNavigationMemory({
      pending: null,
      server,
      serverRevision: "rev-1",
      currentRevision: "rev-2",
      current: null,
    }),
    server,
  );
});

test("re-clicking the selected page or workspace is not a new location", () => {
  assert.equal(
    locationEquals(
      { workspaceId: 2, section: "overview" },
      { workspaceId: 2, section: "overview" },
    ),
    true,
  );
  assert.equal(
    locationEquals(
      { workspaceId: 2, section: "overview" },
      { workspaceId: 2, section: "tools" },
    ),
    false,
  );
  assert.equal(
    locationEquals(
      { workspaceId: 2, section: "overview" },
      { workspaceId: 4, section: "overview" },
    ),
    false,
  );
  assert.equal(
    locationEquals(
      { workspaceId: null, section: "overview" },
      { workspaceId: 2, section: "overview" },
    ),
    false,
  );
});
