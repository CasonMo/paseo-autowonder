import assert from "node:assert/strict";
import test from "node:test";
import {
  activeWorkitemFilterCount,
  boardCategories,
  buildWorkitemListArgs,
  clearWorkitemFilters,
  computeRiskCounts,
  filterWorkitems,
  groupByStatusCategory,
  hasActiveWorkitemFilters,
  matchesRisk,
  mergeItemsByNewest,
  selectEnabledStatusItems,
  workitemAssigneeText,
} from "../client/workitems/model";
import { WORKITEMS_PER_STATUS } from "../shared/contracts";

const NOW = Date.parse("2026-12-21T12:00:00.000Z");

test("builds per-status list arguments with personal scope and filters", () => {
  const base = {
    workspaceId: 3,
    statusCategory: "NEW" as const,
    mineTab: "all" as const,
    typeFilter: "all" as const,
    keyword: "  ",
  };
  assert.deepEqual(buildWorkitemListArgs(base), {
    workspaceId: 3,
    statusCategory: "NEW",
    size: WORKITEMS_PER_STATUS,
  });
  assert.deepEqual(
    buildWorkitemListArgs({
      ...base,
      mineTab: "pending",
      typeFilter: "BUG",
      keyword: " crash ",
    }),
    {
      workspaceId: 3,
      statusCategory: "NEW",
      size: WORKITEMS_PER_STATUS,
      workType: "BUG",
      keyword: "crash",
      pendingDecisionOnly: true,
    },
  );
  assert.equal(
    buildWorkitemListArgs({ ...base, mineTab: "commented" }).mineScope,
    "COMMENTED",
  );
});

test("risk predicates and counts handle scheduled, stale, stalled and failed items", () => {
  const items = [
    {
      id: 1,
      health: "STALLED",
      statusCategory: "IN_PROGRESS",
      executionStatus: "FAILED",
      gmtModified: "2026-12-01T00:00:00.000Z",
    },
    {
      id: 2,
      statusCategory: "PENDING_DECISION",
      pendingDecision: true,
      scheduledStartAt: "2026-12-20T00:00:00.000Z",
      gmtModified: "2026-12-20T00:00:00.000Z",
    },
    {
      id: 3,
      statusCategory: "DONE",
      scheduledStartAt: "2026-12-20T00:00:00.000Z",
      gmtModified: "2026-12-01T00:00:00.000Z",
    },
  ];
  assert.equal(matchesRisk(items[0], "stuck", NOW), true);
  assert.equal(matchesRisk(items[0], "failed", NOW), true);
  assert.equal(matchesRisk(items[0], "stale", NOW), true);
  assert.equal(matchesRisk(items[1], "scheduled", NOW), true);
  assert.equal(matchesRisk(items[1], "pending", NOW), true);
  assert.equal(matchesRisk(items[2], "scheduled", NOW), false);
  assert.equal(matchesRisk(items[2], "stale", NOW), false);
  const counts = computeRiskCounts(items, NOW);
  assert.equal(counts.stuck, 1);
  assert.equal(counts.pending, 1);
  assert.equal(counts.failed, 1);
  assert.equal(counts.scheduled, 1);
  assert.equal(counts.stale, 1);
});

test("merges duplicates by newest version or modification time", () => {
  const older = { id: 5, version: 1, title: "older" };
  const newer = { id: 5, version: 2, title: "newer" };
  assert.deepEqual(mergeItemsByNewest([[older], [newer]]), [newer]);
  assert.deepEqual(
    mergeItemsByNewest([
      [{ id: 6, gmtModified: "2026-12-21T00:00:00.000Z", title: "first" }],
      [{ id: 6, gmtModified: "2026-12-20T00:00:00.000Z", title: "second" }],
    ])[0].title,
    "first",
  );
});

test("filters by status and risk and groups by category", () => {
  const items = [
    { id: 1, statusCategory: "NEW", risk: true, health: "STALLED" },
    { id: 2, statusCategory: "DONE", health: "OK" },
    { id: 3, statusCategory: "CANCELED", health: "OK" },
  ];
  assert.deepEqual(
    filterWorkitems(items, { statusFilter: "DONE", riskFilter: null }, NOW).map((i) => i.id),
    [2],
  );
  assert.deepEqual(
    filterWorkitems(items, { statusFilter: "all", riskFilter: "stuck" }, NOW).map((i) => i.id),
    [1],
  );
  const grouped = groupByStatusCategory(items);
  assert.equal(grouped.get("NEW")?.length, 1);
  assert.equal(grouped.get("CANCELED")?.length, 1);
});

test("disabled canceled group is excluded from merged items, stats and errors", () => {
  const canceled = [{ id: 9, statusCategory: "CANCELED", health: "STALLED" }];
  const active = [{ id: 1, statusCategory: "NEW", health: "OK" }];
  const merged = selectEnabledStatusItems([
    { category: "NEW", items: active, enabled: true },
    { category: "CANCELED", items: canceled, enabled: false },
  ]);
  assert.deepEqual(merged.map((item) => item.id), [1]);
  assert.equal(computeRiskCounts(merged, NOW).stuck, 0);
});

test("board categories hide canceled unless requested", () => {
  assert.deepEqual(boardCategories(false, "all"), [
    "NEW",
    "IN_PROGRESS",
    "PENDING_DECISION",
    "DONE",
  ]);
  assert.deepEqual(boardCategories(true, "all"), [
    "NEW",
    "IN_PROGRESS",
    "PENDING_DECISION",
    "DONE",
    "CANCELED",
  ]);
  assert.deepEqual(boardCategories(false, "CANCELED"), ["CANCELED"]);
  assert.deepEqual(boardCategories(false, "DONE"), ["DONE"]);
});

test("filter count, clear filters and active detection", () => {
  const filters = {
    mineTab: "assigned" as const,
    typeFilter: "BUG" as const,
    keyword: "",
    riskFilter: "failed" as const,
    statusFilter: "IN_PROGRESS" as const,
    showCanceled: true,
  };
  assert.equal(hasActiveWorkitemFilters(filters), true);
  assert.equal(activeWorkitemFilterCount(filters), 5);
  const cleared = clearWorkitemFilters();
  assert.equal(hasActiveWorkitemFilters(cleared), false);
  assert.equal(activeWorkitemFilterCount(cleared), 0);
});

test("assignee placeholder is localized while real names stay verbatim", () => {
  assert.equal(workitemAssigneeText({ assigneeLabel: "未指派" }, "Unassigned"), "Unassigned");
  assert.equal(workitemAssigneeText({ assigneeLabel: "未指派" }, "未指派"), "未指派");
  assert.equal(workitemAssigneeText({}, "Unassigned"), "Unassigned");
  assert.equal(
    workitemAssigneeText({ assigneeDisplayName: "未指派" }, "Unassigned"),
    "Unassigned",
  );
  assert.equal(
    workitemAssigneeText({ assigneeLabel: "示例处理人 #8" }, "Unassigned"),
    "示例处理人 #8",
  );
  assert.equal(workitemAssigneeText({ assigneeLabel: "Nova #3" }, "Unassigned"), "Nova #3");
  assert.equal(
    workitemAssigneeText({ assigneeLabel: "任务" }, "Unassigned"),
    "任务",
  );
  assert.equal(
    workitemAssigneeText({ assigneeDisplayName: "Demo User" }, "Unassigned"),
    "Demo User",
  );
});
