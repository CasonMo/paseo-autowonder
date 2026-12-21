import assert from "node:assert/strict";
import test from "node:test";
import { resolveRunVersion, runTransitionAvailable } from "../client/scheduled-tasks/model";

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
