import assert from "node:assert/strict";
import test from "node:test";
import {
  navigationConnectionKey,
  resolveConnectionKeyResponse,
} from "../server/navigation-key";

const url = "https://example.test/api/mcp/<token>/";

test("connection keys are stable, isolated and contain no URL material", () => {
  const key = navigationConnectionKey("host-a", url);
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.equal(navigationConnectionKey(" host-a ", ` ${url} `), key);
  assert.notEqual(navigationConnectionKey("host-b", url), key);
  assert.notEqual(
    navigationConnectionKey("host-a", "https://example.test/api/mcp/<other>/"),
    key,
  );
  assert.equal(key.includes("example.test"), false);
  assert.equal(key.includes("<token>"), false);
});

test("connection key RPC validates the observed settings revision and returns only that connection memory", () => {
  const keyA = navigationConnectionKey("host-a", url);
  const keyB = navigationConnectionKey("host-a", "https://example.test/api/mcp/<other>/");
  const state = {
    status: "ready" as const,
    revision: "rev-1",
    values: {
      mcpUrl: ` ${url} `,
      navigationMemory: {
        [keyA]: { workspaceId: 2, section: "overview" },
        [keyB]: { workspaceId: 4, section: "skills" },
      },
    },
  };

  const ready = resolveConnectionKeyResponse("host-a", "rev-1", state);
  assert.equal(ready.status, "ready");
  if (ready.status !== "ready") return;
  assert.equal(ready.key, keyA);
  assert.deepEqual(ready.memory, { workspaceId: 2, section: "overview" });

  const stale = resolveConnectionKeyResponse("host-a", "rev-old", state);
  assert.deepEqual(stale, { status: "stale", revision: "rev-1" });
  assert.equal("key" in stale, false);

  const unconfigured = resolveConnectionKeyResponse("host-a", "rev-1", {
    ...state,
    values: { ...state.values, mcpUrl: "   " },
  });
  assert.deepEqual(unconfigured, { status: "unconfigured", revision: "rev-1" });

  const invalidSettings = resolveConnectionKeyResponse("host-a", "rev-1", {
    status: "invalid",
    revision: "rev-1",
  });
  assert.deepEqual(invalidSettings, { status: "unconfigured", revision: "rev-1" });

  const malformedMemory = resolveConnectionKeyResponse("host-a", "rev-1", {
    ...state,
    values: {
      mcpUrl: url,
      navigationMemory: { [keyA]: { workspaceId: 2, section: "unknown-page" } },
    },
  });
  assert.equal(malformedMemory.status, "ready");
  if (malformedMemory.status === "ready") {
    assert.equal(malformedMemory.memory, null);
  }
});

test("A to B to A connection keys return each connection's memory", () => {
  const keyA = navigationConnectionKey("host-a", url);
  const keyB = navigationConnectionKey("host-a", "https://example.test/api/mcp/<other>/");
  const state = {
    status: "ready" as const,
    revision: "rev-1",
    values: {
      mcpUrl: url,
      navigationMemory: {
        [keyA]: { workspaceId: 2, section: "overview" },
        [keyB]: { workspaceId: 4, section: "skills" },
      },
    },
  };
  const firstA = resolveConnectionKeyResponse("host-a", "rev-1", state);
  const b = resolveConnectionKeyResponse(
    "host-a",
    "rev-1",
    { ...state, values: { ...state.values, mcpUrl: "https://example.test/api/mcp/<other>/" } },
  );
  const backToA = resolveConnectionKeyResponse("host-a", "rev-1", state);
  assert.equal(firstA.status, "ready");
  assert.equal(b.status, "ready");
  assert.equal(backToA.status, "ready");
  if (firstA.status === "ready" && b.status === "ready" && backToA.status === "ready") {
    assert.deepEqual(firstA.memory, { workspaceId: 2, section: "overview" });
    assert.deepEqual(b.memory, { workspaceId: 4, section: "skills" });
    assert.deepEqual(backToA.memory, { workspaceId: 2, section: "overview" });
  }
});
