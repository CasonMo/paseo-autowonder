import {
  WORKITEM_STATUS_CATEGORIES,
  WORKITEMS_PER_STATUS,
  type WorkitemStatusCategory,
} from "../../shared/contracts";
import { asNumber, asString, displayStatus } from "../lib";

export type MineTab = "all" | "pending" | "created" | "assigned" | "watched" | "commented";
export type TypeFilter = "all" | "REQ" | "BUG" | "TASK";
export type RiskFilter = "stuck" | "pending" | "failed" | "scheduled" | "stale";
export type StatusFilter = "all" | WorkitemStatusCategory;
export type WorkitemViewMode = "board" | "list";

export interface WorkitemFilterState {
  mineTab: MineTab;
  typeFilter: TypeFilter;
  keyword: string;
  riskFilter: RiskFilter | null;
  statusFilter: StatusFilter;
  showCanceled: boolean;
}

export const DEFAULT_WORKITEM_FILTERS: WorkitemFilterState = {
  mineTab: "all",
  typeFilter: "all",
  keyword: "",
  riskFilter: null,
  statusFilter: "all",
  showCanceled: false,
};

export const MINE_TABS: { id: MineTab; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "pending", label: "待我决策" },
  { id: "created", label: "我创建的" },
  { id: "assigned", label: "指派给我的" },
  { id: "watched", label: "我关注的" },
  { id: "commented", label: "我参与的" },
];

export const COMMON_MINE_TABS: MineTab[] = ["all", "pending", "commented"];

export const TYPE_FILTERS: { id: TypeFilter; label: string }[] = [
  { id: "all", label: "全部类型" },
  { id: "REQ", label: "需求" },
  { id: "BUG", label: "缺陷" },
  { id: "TASK", label: "任务" },
];

export const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "NEW", label: "待处理" },
  { id: "IN_PROGRESS", label: "执行中" },
  { id: "PENDING_DECISION", label: "待决策" },
  { id: "DONE", label: "已完成" },
  { id: "CANCELED", label: "已取消" },
];

export const BOARD_COLUMNS: { category: WorkitemStatusCategory; label: string }[] = [
  { category: "NEW", label: "待处理" },
  { category: "IN_PROGRESS", label: "执行中" },
  { category: "PENDING_DECISION", label: "待决策" },
  { category: "DONE", label: "已完成" },
];

export const RISK_DEFS: { id: RiskFilter; label: string }[] = [
  { id: "stuck", label: "停滞" },
  { id: "pending", label: "待决策" },
  { id: "failed", label: "执行失败" },
  { id: "scheduled", label: "计划未启动" },
  { id: "stale", label: "7 天未更新" },
];

export function isStuck(item: Record<string, unknown>): boolean {
  const health = asString(item.health);
  return health !== "" && health !== "OK";
}

export function isPendingDecision(item: Record<string, unknown>): boolean {
  return item.pendingDecision === true || asString(item.statusCategory) === "PENDING_DECISION";
}

export function isExecutionFailed(item: Record<string, unknown>): boolean {
  return asString(item.executionStatus) === "FAILED";
}

export function isScheduledNotStarted(item: Record<string, unknown>, now = Date.now()): boolean {
  const startAt = asString(item.scheduledStartAt);
  if (!startAt) return false;
  const category = asString(item.statusCategory);
  if (category === "DONE" || category === "CANCELED") return false;
  const parsedStart = Date.parse(startAt);
  return (
    Number.isFinite(parsedStart) &&
    parsedStart < now &&
    asString(item.scheduledStartTriggeredAt) === ""
  );
}

export function isStale(item: Record<string, unknown>, now = Date.now()): boolean {
  const category = asString(item.statusCategory);
  if (category === "DONE" || category === "CANCELED") return false;
  const modified = Date.parse(asString(item.gmtModified));
  return Number.isFinite(modified) && now - modified > 7 * 24 * 60 * 60 * 1000;
}

export function matchesRisk(item: Record<string, unknown>, risk: RiskFilter, now = Date.now()): boolean {
  if (risk === "stuck") return isStuck(item);
  if (risk === "pending") return isPendingDecision(item);
  if (risk === "failed") return isExecutionFailed(item);
  if (risk === "scheduled") return isScheduledNotStarted(item, now);
  return isStale(item, now);
}

export function computeRiskCounts(
  items: Record<string, unknown>[],
  now = Date.now(),
): Record<RiskFilter, number> {
  const counts: Record<RiskFilter, number> = {
    stuck: 0,
    pending: 0,
    failed: 0,
    scheduled: 0,
    stale: 0,
  };
  for (const item of items) {
    for (const risk of RISK_DEFS) {
      if (matchesRisk(item, risk.id, now)) counts[risk.id] += 1;
    }
  }
  return counts;
}

export function isNewerItem(
  next: Record<string, unknown>,
  previous: Record<string, unknown>,
): boolean {
  const nextVersion = asNumber(next.version) ?? -1;
  const previousVersion = asNumber(previous.version) ?? -1;
  if (nextVersion !== previousVersion) return nextVersion > previousVersion;
  return asString(next.gmtModified) > asString(previous.gmtModified);
}

export function mergeItemsByNewest(
  groups: Record<string, unknown>[][],
): Record<string, unknown>[] {
  const merged = new Map<string, Record<string, unknown>>();
  for (const group of groups) {
    for (const item of group) {
      const id = asString(item.id);
      if (!id) continue;
      const existing = merged.get(id);
      if (!existing || isNewerItem(item, existing)) merged.set(id, item);
    }
  }
  return [...merged.values()];
}

export function buildWorkitemListArgs(input: {
  workspaceId: number;
  statusCategory: WorkitemStatusCategory;
  mineTab: MineTab;
  typeFilter: TypeFilter;
  keyword: string;
}): Record<string, unknown> {
  const args: Record<string, unknown> = {
    workspaceId: input.workspaceId,
    statusCategory: input.statusCategory,
    size: WORKITEMS_PER_STATUS,
  };
  if (input.typeFilter !== "all") args.workType = input.typeFilter;
  if (input.keyword.trim()) args.keyword = input.keyword.trim();
  if (input.mineTab === "pending") args.pendingDecisionOnly = true;
  if (input.mineTab === "created") args.mineScope = "CREATED";
  if (input.mineTab === "assigned") args.mineScope = "ASSIGNED";
  if (input.mineTab === "watched") args.mineScope = "WATCHED";
  if (input.mineTab === "commented") args.mineScope = "COMMENTED";
  return args;
}

export function filterWorkitems(
  items: Record<string, unknown>[],
  filters: { riskFilter: RiskFilter | null; statusFilter: StatusFilter },
  now = Date.now(),
): Record<string, unknown>[] {
  return items.filter((item) => {
    if (filters.statusFilter !== "all" && asString(item.statusCategory) !== filters.statusFilter) {
      return false;
    }
    if (filters.riskFilter && !matchesRisk(item, filters.riskFilter, now)) return false;
    return true;
  });
}

export function groupByStatusCategory(
  items: Record<string, unknown>[],
): Map<string, Record<string, unknown>[]> {
  const map = new Map<string, Record<string, unknown>[]>();
  for (const item of items) {
    const category = asString(item.statusCategory) || "NEW";
    const list = map.get(category) ?? [];
    list.push(item);
    map.set(category, list);
  }
  return map;
}

export function hasActiveWorkitemFilters(filters: WorkitemFilterState): boolean {
  return (
    filters.mineTab !== "all" ||
    filters.typeFilter !== "all" ||
    filters.keyword.trim() !== "" ||
    filters.riskFilter !== null ||
    filters.statusFilter !== "all" ||
    filters.showCanceled
  );
}

export function activeWorkitemFilterCount(
  filters: Pick<
    WorkitemFilterState,
    "mineTab" | "typeFilter" | "riskFilter" | "statusFilter" | "showCanceled"
  >,
): number {
  let count = 0;
  if (filters.mineTab !== "all") count += 1;
  if (filters.typeFilter !== "all") count += 1;
  if (filters.riskFilter !== null) count += 1;
  if (filters.statusFilter !== "all") count += 1;
  if (filters.showCanceled) count += 1;
  return count;
}

export function selectEnabledStatusItems(
  groups: {
    category: WorkitemStatusCategory;
    items: Record<string, unknown>[];
    enabled: boolean;
  }[],
): Record<string, unknown>[] {
  return mergeItemsByNewest(
    groups.filter((group) => group.enabled).map((group) => group.items),
  );
}

export function clearWorkitemFilters(): WorkitemFilterState {
  return { ...DEFAULT_WORKITEM_FILTERS };
}

export function workitemStatusCategories(showCanceled: boolean): WorkitemStatusCategory[] {
  return showCanceled
    ? [...WORKITEM_STATUS_CATEGORIES]
    : WORKITEM_STATUS_CATEGORIES.filter((category) => category !== "CANCELED");
}

export function boardCategories(showCanceled: boolean, statusFilter: StatusFilter): string[] {
  const base = BOARD_COLUMNS.map((column) => column.category) as string[];
  const visible = showCanceled || statusFilter === "CANCELED" ? [...base, "CANCELED"] : base;
  if (statusFilter === "all") return visible;
  return visible.filter((category) => category === statusFilter);
}

/**
 * Resolves the visible assignee text. Only the "未指派" placeholder produced
 * by withAssigneeLabel is localized; real names and identifiers are returned
 * verbatim.
 */
export function workitemAssigneeText(
  item: Record<string, unknown>,
  unassignedLabel: string,
): string {
  const label = asString(item.assigneeLabel);
  if (label) return label === "未指派" ? unassignedLabel : label;
  const fallback = asString(item.assigneeDisplayName) || asString(item.assigneeName);
  return fallback && fallback !== "未指派" ? fallback : unassignedLabel;
}

interface DeliveryStateInput {
  isSuccess: boolean;
  isFetching: boolean;
  isError: boolean;
  closed: unknown;
}

export function isDeliveryStateReady(input: DeliveryStateInput): boolean {
  return (
    input.isSuccess &&
    !input.isFetching &&
    !input.isError &&
    typeof input.closed === "boolean"
  );
}

function summarizeExecutionStatuses(
  executions: Record<string, unknown>[],
  t: (text: string) => string,
): string {
  const counts = new Map<string, number>();
  for (const execution of executions) {
    const status = asString(execution.status) || "UNKNOWN";
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([status, count]) => `${t(displayStatus(status)) || status} ${count}`)
    .join(" · ");
}

interface DeliverySummary {
  stateKnown: boolean;
  statusLabel: string;
  statusTone: "muted" | "accent" | "warning";
  summaryLine: string;
}

export function buildDeliverySummary(input: {
  state: DeliveryStateInput;
  executions: Record<string, unknown>[];
  restarts: Record<string, unknown>[];
  t: (text: string) => string;
}): DeliverySummary {
  const { state, executions, restarts, t } = input;
  const stateKnown =
    state.isSuccess && !state.isError && typeof state.closed === "boolean";
  const statusLabel = stateKnown
    ? state.closed === true
      ? t("已关闭")
      : t("未关闭")
    : state.isError
      ? t("交付状态未就绪")
      : state.isFetching
        ? t("加载中…")
        : t("交付状态未就绪");
  const statusTone: "muted" | "accent" | "warning" = stateKnown
    ? state.closed === true
      ? "muted"
      : "accent"
    : state.isError
      ? "warning"
      : "muted";
  const executionCount = executions.length;
  const restartCount = restarts.length;
  const executionSummary = summarizeExecutionStatuses(executions, t);
  const statusSummary = stateKnown
    ? executionSummary || t("暂无执行记录")
    : "";
  const summaryLine = [
    `${t("执行记录")} ${stateKnown ? executionCount : "—"}`,
    `${t("重启记录")} ${stateKnown ? restartCount : "—"}`,
    ...(statusSummary ? [statusSummary] : []),
  ].join(" · ");
  return {
    stateKnown,
    statusLabel,
    statusTone,
    summaryLine,
  };
}
