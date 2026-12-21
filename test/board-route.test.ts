import assert from "node:assert/strict";
import test from "node:test";
import {
  boardRouteKey,
  isWorkspaceAvailable,
  planBoardRoute,
  resolveBoardRoute,
} from "../client/board-route";

test("repeated clicks on one notification produce distinct route identities", () => {
  const route = { section: "workitems", workspaceId: "2", workitemId: "7" };
  const first = boardRouteKey({ ...route, openAt: "100-1" });
  const second = boardRouteKey({ ...route, openAt: "100-2" });
  assert.ok(first);
  assert.ok(second);
  assert.notEqual(first, second);
  assert.equal(boardRouteKey(route), "2:7:");
});

test("route resolution validates workspace availability", () => {
  const projects = [{ id: 2, name: "Alpha" }, { id: 4, name: "Beta" }];
  assert.deepEqual(resolveBoardRoute({ workspaceId: "4", workitemId: "8" }, 2), {
    workspaceId: 4,
    workitemId: 8,
  });
  assert.deepEqual(resolveBoardRoute({ workitemId: "8" }, 2), {
    workspaceId: 2,
    workitemId: 8,
  });
  assert.equal(isWorkspaceAvailable(projects, 4), true);
  assert.equal(isWorkspaceAvailable(projects, 3), false);
  assert.equal(isWorkspaceAvailable(projects, null), false);
});

test("workitem-only cold-start route waits for the fallback workspace", () => {
  const projects = [{ id: 2, name: "Alpha" }, { id: 4, name: "Beta" }];
  assert.deepEqual(planBoardRoute({ section: "workitems", workitemId: "8" }, projects, null), {
    kind: "wait",
  });
  assert.deepEqual(planBoardRoute({ workitemId: "8" }, [], null), { kind: "wait" });
  assert.deepEqual(planBoardRoute({ workitemId: "8" }, projects, 4), {
    kind: "open",
    workspaceId: 4,
    workitemId: 8,
  });
});

test("invalid workspaces invalidate route opens", () => {
  const projects = [{ id: 2, name: "Alpha" }];
  assert.deepEqual(planBoardRoute({ workspaceId: "9", workitemId: "8" }, projects, 2), {
    kind: "invalid",
    workspaceId: 9,
    workitemId: 8,
  });
  assert.deepEqual(planBoardRoute({ workspaceId: "9" }, projects, 2), {
    kind: "invalid",
    workspaceId: 9,
    workitemId: null,
  });
  assert.deepEqual(planBoardRoute({ workitemId: "8" }, projects, 4), {
    kind: "invalid",
    workspaceId: 4,
    workitemId: 8,
  });
  assert.deepEqual(planBoardRoute({ workspaceId: "4" }, [{ id: 2 }, { id: 4 }], 2), {
    kind: "select-workspace",
    workspaceId: 4,
  });
  assert.deepEqual(planBoardRoute(undefined, projects, 2), { kind: "none" });
});
