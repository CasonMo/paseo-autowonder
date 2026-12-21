import assert from "node:assert/strict";
import test from "node:test";
import {
  isRunCancelConfirmed,
  resolveRunVersion,
  runTransitionAvailable,
} from "../client/scheduled-tasks/model";

test("run actions prefer the selected run version over the task version", () => {
  assert.equal(resolveRunVersion({ version: 8 }, { version: 3 }), 8);
  assert.equal(resolveRunVersion({ run: { version: 6 } }, { version: 3 }), 6);
  assert.equal(resolveRunVersion({}, { version: 4 }), 4);
  assert.equal(resolveRunVersion({}, { version: "not-number" }), undefined);
});

test("run transitions require a run version and matching status", () => {
  assert.equal(
    runTransitionAvailable({
      status: "RUNNING",
      action: "pause-run",
      version: 2,
      loading: false,
      busy: false,
    }),
    true,
  );
  assert.equal(
    runTransitionAvailable({
      status: "RUNNING",
      action: "pause-run",
      version: undefined,
      loading: false,
      busy: false,
    }),
    false,
  );
  assert.equal(
    runTransitionAvailable({
      status: "DONE",
      action: "cancel-run",
      version: 2,
      loading: false,
      busy: false,
    }),
    false,
  );
  assert.equal(
    runTransitionAvailable({
      status: "PAUSED",
      action: "cancel-run",
      version: 2,
      loading: true,
      busy: false,
    }),
    false,
  );
});

test("run transitions are blocked while the run detail is fetching or failed", () => {
  assert.equal(
    runTransitionAvailable({
      status: "RUNNING",
      action: "pause-run",
      version: 2,
      loading: true,
      busy: false,
    }),
    false,
  );
  assert.equal(
    runTransitionAvailable({
      status: "RUNNING",
      action: "pause-run",
      version: 2,
      loading: false,
      failed: true,
      busy: false,
    }),
    false,
  );
  assert.equal(
    runTransitionAvailable({
      status: "RUNNING",
      action: "pause-run",
      version: 2,
      loading: false,
      failed: false,
      busy: true,
    }),
    false,
  );
});

test("cancel confirmation only applies to the current run and version", () => {
  const confirmation = { runId: 11, version: 4 };
  assert.equal(isRunCancelConfirmed(confirmation, 11, 4), true);
  assert.equal(isRunCancelConfirmed(confirmation, 12, 4), false);
  assert.equal(isRunCancelConfirmed(confirmation, 11, 5), false);
  assert.equal(isRunCancelConfirmed(confirmation, null, 4), false);
  assert.equal(isRunCancelConfirmed(confirmation, 11, undefined), false);
  assert.equal(isRunCancelConfirmed(null, 11, 4), false);
});
