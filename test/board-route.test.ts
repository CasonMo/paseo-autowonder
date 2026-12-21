import assert from "node:assert/strict";
import test from "node:test";
import {
  boardNavigationIntentKey,
  boardRouteKey,
  invalidBoardRouteMemory,
  isNavigationIntentConsumed,
  isWorkspaceAvailable,
  notificationsBoardParams,
  planBoardRoute,
  resolveBoardRoute,
} from "../client/board-route";
import { planInitialWorkspace } from "../client/navigation-memory";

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

test("navigation intent identity includes section, workspace, workitem and openAt", () => {
  const base = {
    section: "workitems",
    workspaceId: "4",
    workitemId: "7",
    openAt: "1",
  };
  assert.equal(boardNavigationIntentKey(base), boardNavigationIntentKey({ ...base }));
  assert.notEqual(
    boardNavigationIntentKey(base),
    boardNavigationIntentKey({ ...base, section: "overview" }),
  );
  assert.notEqual(
    boardNavigationIntentKey(base),
    boardNavigationIntentKey({ ...base, workspaceId: "5" }),
  );
  assert.notEqual(
    boardNavigationIntentKey(base),
    boardNavigationIntentKey({ ...base, workitemId: "8" }),
  );
  assert.notEqual(
    boardNavigationIntentKey(base),
    boardNavigationIntentKey({ ...base, openAt: "2" }),
  );
  assert.equal(boardNavigationIntentKey({}), null);
  assert.equal(boardNavigationIntentKey(undefined), null);
});

test("consumed intent suppression allows new sections, repeated notifications and resets", () => {
  const firstWorkspacePage = { section: "overview", workspaceId: "4" };
  const secondWorkspacePage = { section: "skills", workspaceId: "4" };
  const consumedWorkspacePage = boardNavigationIntentKey(firstWorkspacePage);
  assert.equal(
    isNavigationIntentConsumed(firstWorkspacePage, consumedWorkspacePage),
    true,
  );
  assert.equal(
    isNavigationIntentConsumed(secondWorkspacePage, consumedWorkspacePage),
    false,
  );

  const firstNotification = notificationsBoardParams("100-1");
  const secondNotification = notificationsBoardParams("100-2");
  const consumedNotification = boardNavigationIntentKey(firstNotification);
  assert.equal(
    isNavigationIntentConsumed(firstNotification, consumedNotification),
    true,
  );
  assert.equal(
    isNavigationIntentConsumed(secondNotification, consumedNotification),
    false,
  );
  // Switching connections must still suppress the exact same old link.
  assert.equal(
    isNavigationIntentConsumed(notificationsBoardParams("100-1"), consumedNotification),
    true,
  );
  // A normal entry has no intent and clears the previous consumed marker.
  assert.equal(boardNavigationIntentKey({}), null);
  assert.equal(isNavigationIntentConsumed({}, consumedNotification), false);
});

test("workspace-only invalid links remember the actual page in the valid fallback workspace", () => {
  const projects = [{ id: 2 }, { id: 4 }];
  const link = { section: "executions", workspaceId: "999" };
  const fromMemory = planInitialWorkspace(
    link,
    { workspaceId: 4, section: "notifications" },
    projects,
    true,
  );
  assert.equal(fromMemory.status, "ready");
  if (fromMemory.status !== "ready") return;
  assert.equal(fromMemory.workspaceId, 4);
  const invalidPlan = planBoardRoute(link, projects, fromMemory.workspaceId);
  assert.deepEqual(invalidPlan, {
    kind: "invalid",
    workspaceId: 999,
    workitemId: null,
  });
  assert.deepEqual(
    invalidBoardRouteMemory(invalidPlan, "executions", fromMemory.workspaceId),
    { workspaceId: 4, section: "executions" },
  );

  const fromLostMemory = planInitialWorkspace(
    link,
    { workspaceId: 404, section: "notifications" },
    projects,
    true,
  );
  assert.equal(fromLostMemory.status, "ready");
  if (fromLostMemory.status !== "ready") return;
  assert.equal(fromLostMemory.workspaceId, 2);
  assert.deepEqual(
    invalidBoardRouteMemory(invalidPlan, "executions", fromLostMemory.workspaceId),
    { workspaceId: 2, section: "executions" },
  );
});

test("invalid workitem links and unavailable targets do not rewrite navigation memory", () => {
  const projects = [{ id: 2 }];
  const workitemPlan = planBoardRoute(
    { section: "workitems", workspaceId: "999", workitemId: "7" },
    projects,
    2,
  );
  assert.deepEqual(workitemPlan, {
    kind: "invalid",
    workspaceId: 999,
    workitemId: 7,
  });
  assert.equal(invalidBoardRouteMemory(workitemPlan, "workitems", 2), null);

  const workspacePlan = planBoardRoute({ workspaceId: "999" }, projects, 2);
  assert.equal(invalidBoardRouteMemory(workspacePlan, "executions", null), null);
  assert.equal(invalidBoardRouteMemory(workspacePlan, null, 2), null);
});
