import assert from "node:assert/strict";
import test from "node:test";
import {
  computeExecutionWindow,
  filterExecutions,
  isActiveExecution,
} from "../client/executions/model";

test("each fetch round pins a fresh execution window", () => {
  const first = computeExecutionWindow(24, Date.parse("2026-12-21T00:00:00.000Z"));
  const second = computeExecutionWindow(24, Date.parse("2026-12-21T01:00:00.000Z"));
  assert.equal(first.createdFrom, "2026-12-20T00:00:00.000Z");
  assert.equal(first.createdTo, "2026-12-21T00:00:00.000Z");
  assert.equal(second.createdFrom, "2026-12-20T01:00:00.000Z");
  assert.equal(second.createdTo, "2026-12-21T01:00:00.000Z");
  assert.notEqual(first.createdTo, second.createdTo);
});

test("filters executions by status and search text", () => {
  const items = [
    { dispatchId: 11, workitemId: 22, status: "RUNNING", agentId: 5 },
    { dispatchId: 12, workitemId: 23, status: "FAILED", agentId: 6 },
    { dispatchId: 13, workitemId: 24, status: "PAUSED", agentId: 5 },
  ];
  assert.equal(isActiveExecution("running"), true);
  assert.equal(isActiveExecution("failed"), false);
  assert.deepEqual(
    filterExecutions(items, "active", "", () => "Nova").map((i) => i.dispatchId),
    [11],
  );
  assert.deepEqual(
    filterExecutions(items, "all", "nova", (id) => (id === 5 ? "Nova" : "Orion")).map(
      (i) => i.dispatchId,
    ),
    [11, 13],
  );
  assert.deepEqual(
    filterExecutions(items, "failed", "", () => "").map((i) => i.dispatchId),
    [12],
  );
});

test("long-running filter selects only stale active executions", () => {
  const now = Date.parse("2026-12-21T12:00:00.000Z");
  const items = [
    { dispatchId: 1, status: "RUNNING", createdAt: "2026-12-21T10:00:00.000Z" },
    { dispatchId: 2, status: "RUNNING", createdAt: "2026-12-21T11:45:00.000Z" },
    { dispatchId: 3, status: "SUCCEEDED", createdAt: "2026-12-21T09:00:00.000Z" },
  ];
  assert.deepEqual(
    filterExecutions(items, "long_running", "", () => "", now).map((item) => item.dispatchId),
    [1],
  );
});
