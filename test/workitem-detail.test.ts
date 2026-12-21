import assert from "node:assert/strict";
import test from "node:test";
import { translateText } from "../client/i18n";
import {
  buildDeliverySummary,
  isDeliveryStateReady,
} from "../client/workitems/model";

const zh = (text: string) => translateText("zh-CN", text);
const en = (text: string) => translateText("en", text);

test("delivery controls require a settled valid delivery state", () => {
  const settled = { isSuccess: true, isFetching: false, isError: false, closed: false };
  assert.equal(isDeliveryStateReady(settled), true);
  assert.equal(isDeliveryStateReady({ ...settled, closed: true }), true);
  assert.equal(isDeliveryStateReady({ ...settled, closed: undefined }), false);
  assert.equal(isDeliveryStateReady({ ...settled, closed: null }), false);
  assert.equal(isDeliveryStateReady({ ...settled, isSuccess: false }), false);
  assert.equal(isDeliveryStateReady({ ...settled, isFetching: true }), false);
  assert.equal(isDeliveryStateReady({ ...settled, isError: true }), false);
});

test("delivery summary counts repeated statuses and translates in Chinese and English", () => {
  const executions = [
    { status: "FAILED" },
    { status: "FAILED" },
    { status: "RUNNING" },
  ];
  const restarts = [{ id: 1 }, { id: 2 }];
  const state = { isSuccess: true, isFetching: false, isError: false, closed: false };

  const zhSummary = buildDeliverySummary({ state, executions, restarts, t: zh });
  assert.equal(zhSummary.stateKnown, true);
  assert.equal(zhSummary.statusLabel, "未关闭");
  assert.equal(zhSummary.statusTone, "accent");
  assert.equal(
    zhSummary.summaryLine,
    "执行记录 3 · 重启记录 2 · 失败 2 · 运行中 1",
  );

  const enSummary = buildDeliverySummary({ state, executions, restarts, t: en });
  assert.equal(enSummary.statusLabel, "Open");
  assert.equal(
    enSummary.summaryLine,
    "Execution records 3 · Restart records 2 · Failed 2 · Running 1",
  );

  const closed = buildDeliverySummary({
    state: { ...state, closed: true },
    executions,
    restarts,
    t: en,
  });
  assert.equal(closed.statusLabel, "Closed");
  assert.equal(closed.statusTone, "muted");
});

test("delivery summary handles empty executions in both languages", () => {
  const state = { isSuccess: true, isFetching: false, isError: false, closed: false };
  const zhSummary = buildDeliverySummary({
    state,
    executions: [],
    restarts: [],
    t: zh,
  });
  assert.equal(zhSummary.summaryLine, "执行记录 0 · 重启记录 0 · 暂无执行记录");

  const enSummary = buildDeliverySummary({
    state,
    executions: [],
    restarts: [],
    t: en,
  });
  assert.equal(
    enSummary.summaryLine,
    "Execution records 0 · Restart records 0 · No execution records",
  );
});

test("delivery summary marks loading and error states as unavailable", () => {
  const executions = [{ status: "FAILED" }];
  const restarts = [{ id: 1 }];

  const loading = buildDeliverySummary({
    state: { isSuccess: false, isFetching: true, isError: false, closed: undefined },
    executions,
    restarts,
    t: zh,
  });
  assert.equal(loading.stateKnown, false);
  assert.equal(loading.statusLabel, "加载中…");
  assert.equal(loading.statusTone, "muted");
  assert.equal(loading.summaryLine, "执行记录 — · 重启记录 —");

  const failed = buildDeliverySummary({
    state: { isSuccess: false, isFetching: false, isError: true, closed: false },
    executions,
    restarts,
    t: en,
  });
  assert.equal(failed.stateKnown, false);
  assert.equal(failed.statusLabel, "Delivery status unavailable");
  assert.equal(failed.statusTone, "warning");
  assert.equal(failed.summaryLine, "Execution records — · Restart records —");

  const invalid = buildDeliverySummary({
    state: { isSuccess: true, isFetching: false, isError: false, closed: undefined },
    executions,
    restarts,
    t: zh,
  });
  assert.equal(invalid.stateKnown, false);
  assert.equal(invalid.statusLabel, "交付状态未就绪");
});

test("delivery summary keeps cached state during background refresh", () => {
  const summary = buildDeliverySummary({
    state: { isSuccess: true, isFetching: true, isError: false, closed: false },
    executions: [{ status: "SUCCEEDED" }],
    restarts: [],
    t: zh,
  });
  assert.equal(summary.stateKnown, true);
  assert.equal(summary.statusLabel, "未关闭");
  assert.equal(summary.summaryLine, "执行记录 1 · 重启记录 0 · 成功 1");
});
