import assert from "node:assert/strict";
import test from "node:test";
import {
  connectionMatches,
  documentConsentPatchForConnection,
} from "../client/connection-guard";

const expected = {
  hostId: "host-a",
  scope: "host-a::conn:rev-1",
  mcpUrl: "https://example.test/api/mcp/<token>/",
};

test("connection snapshots require the same ready host, scope and MCP URL", () => {
  assert.equal(connectionMatches({ ...expected, ready: true }, expected), true);
  assert.equal(connectionMatches({ ...expected, ready: false }, expected), false);
  assert.equal(
    connectionMatches({ ...expected, scope: "host-a::conn:rev-2", ready: true }, expected),
    false,
  );
  assert.equal(
    connectionMatches({ ...expected, hostId: "host-b", ready: true }, expected),
    false,
  );
  assert.equal(
    connectionMatches(
      { ...expected, mcpUrl: "https://example.test/api/mcp/<other>/", ready: true },
      expected,
    ),
    false,
  );
  assert.equal(connectionMatches({ ...expected, ready: true }, null), false);
});

test("CLI consent is only patched onto the confirmed connection", () => {
  const patch = documentConsentPatchForConnection(expected.mcpUrl);
  assert.deepEqual(
    patch({ mcpUrl: ` ${expected.mcpUrl} `, documentCliConsent: false }),
    { documentCliConsent: true },
  );
  assert.equal(
    patch({
      mcpUrl: "https://example.test/api/mcp/<other>/",
      documentCliConsent: false,
    }),
    null,
  );
  assert.equal(patch({ mcpUrl: "", documentCliConsent: false }), null);
});
