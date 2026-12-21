import assert from "node:assert/strict";
import test from "node:test";
import {
  canPauseDispatch,
  computeExecutionWindow,
  filterExecutions,
  isActiveExecution,
  summarizeExecutions,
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
    { dispatchId: 4, status: "PACKAGING", createdAt: "2026-12-21T09:30:00.000Z" },
    { dispatchId: 5, status: "ACKED", createdAt: "2026-12-21T09:45:00.000Z" },
    { dispatchId: 6, status: "ERROR", createdAt: "2026-12-21T08:00:00.000Z" },
  ];
  assert.deepEqual(
    filterExecutions(items, "long_running", "", () => "", now).map((item) => item.dispatchId),
    [1, 4, 5],
  );
});

test("execution summary counts match status filters for active, error and cancelled statuses", () => {
  const now = Date.parse("2026-12-21T12:00:00.000Z");
  const old = "2026-12-21T10:00:00.000Z";
  const recent = "2026-12-21T11:50:00.000Z";
  const items = [
    { dispatchId: 1, status: "DISPATCHED", createdAt: old },
    { dispatchId: 2, status: "ACKED", createdAt: old },
    { dispatchId: 3, status: "RUNNING", createdAt: recent },
    { dispatchId: 4, status: "PACKAGING", createdAt: old },
    { dispatchId: 5, status: "ERROR", createdAt: old },
    { dispatchId: 6, status: "FAILED", createdAt: old },
    { dispatchId: 7, status: "CANCELLED", createdAt: old },
    { dispatchId: 8, status: "CANCELED", createdAt: old },
    { dispatchId: 9, status: "PAUSED", createdAt: old },
    { dispatchId: 10, status: "SUCCEEDED", createdAt: old },
  ];
  const summary = summarizeExecutions(items, now);
  assert.deepEqual(summary, {
    total: 10,
    active: 4,
    longRunning: 3,
    failed: 2,
    paused: 1,
    succeeded: 1,
    canceled: 2,
  });
  const count = (filter: Parameters<typeof filterExecutions>[1]) =>
    filterExecutions(items, filter, "", () => "", now).length;
  assert.equal(count("active"), summary.active);
  assert.equal(count("long_running"), summary.longRunning);
  assert.equal(count("failed"), summary.failed);
  assert.equal(count("paused"), summary.paused);
  assert.equal(count("succeeded"), summary.succeeded);
  assert.equal(count("canceled"), summary.canceled);
  assert.deepEqual(
    filterExecutions(items, "failed", "", () => "", now).map((item) => item.dispatchId),
    [5, 6],
  );
  assert.deepEqual(
    filterExecutions(items, "canceled", "", () => "", now).map((item) => item.dispatchId),
    [7, 8],
  );
});

test("only dispatch statuses allowed by pause_dispatch are pausable", () => {
  for (const status of ["DISPATCHED", "ACKED", "RUNNING", "running"]) {
    assert.equal(canPauseDispatch(status), true);
  }
  for (const status of [
    "PACKAGING",
    "SUCCEEDED",
    "CANCELED",
    "CANCELLED",
    "ERROR",
    "PAUSED",
    "",
  ]) {
    assert.equal(canPauseDispatch(status), false);
  }
});
