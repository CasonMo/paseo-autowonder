import assert from "node:assert/strict";
import test from "node:test";
import {
  awKey,
  awScopeKey,
  changesKey,
  optionsKey,
  settingsRevisionOf,
} from "../client/query";
import { boardRouteKey, isWorkspaceAvailable, resolveBoardRoute } from "../client/board-route";

test("cache scope uses host id and settings revision without the MCP URL", () => {
  const secretUrl = "https://example.test/api/mcp/secret-token-value/";
  const scope = awScopeKey("host-a", "rev-1");
  const key = awKey(scope, "projects");
  assert.equal(scope, "host-a::rev-1");
  assert.deepEqual(key, ["aw", "host-a::rev-1", "projects"]);
  assert.equal(JSON.stringify(key).includes("secret-token"), false);
  assert.equal(JSON.stringify(key).includes(secretUrl), false);
  assert.notEqual(awScopeKey("host-a", "rev-1"), awScopeKey("host-b", "rev-1"));
  assert.notEqual(awScopeKey("host-a", "rev-1"), awScopeKey("host-a", "rev-2"));
});

test("settings revision changes for ready and invalid states", () => {
  assert.equal(settingsRevisionOf({ status: "ready", revision: "r1" }), "r1");
  assert.equal(settingsRevisionOf({ status: "invalid", revision: "r2" }), "r2");
  assert.equal(settingsRevisionOf({ status: "loading" }), "loading");
  assert.equal(settingsRevisionOf({ status: "error" }), "error");
});

test("shared option keys and changes key stay inside the connection scope", () => {
  const scope = awScopeKey("host-a", "rev-1");
  assert.deepEqual(optionsKey(scope, 7, "agents"), ["aw", scope, 7, "options-agents"]);
  assert.deepEqual(changesKey(scope), ["aw", scope, "changes"]);
});

test("board route identity supports re-opening the same notification", () => {
  const base = { section: "workitems", workspaceId: "3", workitemId: "42" };
  assert.equal(boardRouteKey(base), "3:42:");
  assert.notEqual(boardRouteKey({ ...base, openAt: "1" }), boardRouteKey(base));
  assert.notEqual(
    boardRouteKey({ ...base, openAt: "1" }),
    boardRouteKey({ ...base, openAt: "2" }),
  );
  assert.equal(boardRouteKey({ section: "workitems" }), null);
});

test("board route resolves workspace fallback and validates project membership", () => {
  assert.deepEqual(resolveBoardRoute({ workitemId: "42" }, 5), {
    workspaceId: 5,
    workitemId: 42,
  });
  assert.deepEqual(resolveBoardRoute({ workspaceId: "9", workitemId: "42" }, 5), {
    workspaceId: 9,
    workitemId: 42,
  });
  const projects = [{ id: 5 }, { id: 9 }];
  assert.equal(isWorkspaceAvailable(projects, 9), true);
  assert.equal(isWorkspaceAvailable(projects, 7), false);
  assert.equal(isWorkspaceAvailable(projects, null), false);
});
