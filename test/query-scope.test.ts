import assert from "node:assert/strict";
import test from "node:test";
import {
  awConnectionScope,
  awKey,
  changesKey,
  optionsKey,
} from "../client/query";

test("same MCP connection keeps its scope across preference and CLI consent saves", () => {
  const secretUrl = "https://example.test/api/mcp/secret-token-value/";
  const host = "host-preference";
  const before = {
    status: "ready",
    revision: "rev-1",
    values: {
      mcpUrl: secretUrl,
      uiLocale: "auto",
      riskRadarEnabled: true,
      pollIntervalSeconds: 60,
      documentCliConsent: false,
    },
  };
  const after = {
    ...before,
    revision: "rev-2",
    values: {
      ...before.values,
      uiLocale: "en",
      riskRadarEnabled: false,
      pollIntervalSeconds: 120,
      documentCliConsent: true,
    },
  };
  const scope = awConnectionScope(host, before);
  assert.equal(awConnectionScope(host, after), scope);
  assert.equal(scope.includes("secret-token"), false);
  assert.equal(scope.includes(secretUrl), false);
  const key = awKey(scope, "projects");
  assert.deepEqual(key, ["aw", scope, "projects"]);
  assert.equal(JSON.stringify(key).includes("secret-token"), false);
  assert.equal(JSON.stringify(key).includes(secretUrl), false);
});

test("host changes and MCP connection switches use isolated scopes", () => {
  const urlA = "https://example.test/mcp/a";
  const urlB = "https://example.test/mcp/b";
  const host = "host-connections";
  const a1 = awConnectionScope(host, {
    status: "ready",
    revision: "rev-a1",
    values: { mcpUrl: urlA },
  });
  const a2 = awConnectionScope(host, {
    status: "ready",
    revision: "rev-a2",
    values: { mcpUrl: ` ${urlA} ` },
  });
  assert.equal(a2, a1);

  const b = awConnectionScope(host, {
    status: "ready",
    revision: "rev-b",
    values: { mcpUrl: urlB },
  });
  assert.notEqual(b, a1);

  // Returning to the old URL is a new connection and must not reuse the old scope.
  const backToA = awConnectionScope(host, {
    status: "ready",
    revision: "rev-a3",
    values: { mcpUrl: urlA },
  });
  assert.notEqual(backToA, a1);
  assert.notEqual(backToA, b);

  const otherHost = awConnectionScope("host-other", {
    status: "ready",
    revision: "rev-a1",
    values: { mcpUrl: urlA },
  });
  assert.notEqual(otherHost, a1);
  assert.notEqual(otherHost, backToA);
});

test("non-ready and unconfigured settings get stable connection-free scopes", () => {
  const host = "host-states";
  assert.equal(
    awConnectionScope(host, { status: "loading" }),
    awConnectionScope(host, { status: "loading", revision: "rev-9" }),
  );
  assert.notEqual(
    awConnectionScope(host, { status: "loading" }),
    awConnectionScope(host, { status: "error" }),
  );
  const invalid = awConnectionScope(host, { status: "invalid", revision: "rev-1" });
  const unconfigured = awConnectionScope(host, {
    status: "ready",
    revision: "rev-1",
    values: { mcpUrl: "" },
  });
  assert.notEqual(invalid, unconfigured);
  const connected = awConnectionScope(host, {
    status: "ready",
    revision: "rev-2",
    values: { mcpUrl: "https://example.test/mcp/state" },
  });
  assert.notEqual(connected, invalid);
  assert.notEqual(connected, unconfigured);
});

test("shared option keys and changes key stay inside the connection scope", () => {
  const host = "host-keys";
  const scope = awConnectionScope(host, {
    status: "ready",
    revision: "rev-1",
    values: { mcpUrl: "https://example.test/mcp/keys" },
  });
  assert.deepEqual(optionsKey(scope, 7, "agents"), ["aw", scope, 7, "options-agents"]);
  assert.deepEqual(changesKey(scope), ["aw", scope, "changes"]);
  const afterPreference = awConnectionScope(host, {
    status: "ready",
    revision: "rev-2",
    values: { mcpUrl: "https://example.test/mcp/keys" },
  });
  assert.deepEqual(changesKey(afterPreference), changesKey(scope));
});
