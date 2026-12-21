import assert from "node:assert/strict";
import test from "node:test";
import { boardRouteKey, isWorkspaceAvailable, resolveBoardRoute } from "../client/board-route";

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
