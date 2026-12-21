export const EXECUTION_RANGES = [
  { hours: 24, label: "近 24 小时" },
  { hours: 24 * 7, label: "近 7 天" },
  { hours: 24 * 30, label: "近 30 天" },
  { hours: 24 * 90, label: "近 90 天" },
] as const;

export const EXECUTION_PAGE_SIZE = 100;
export const EXECUTION_MAX_PAGES = 5;
export const EXECUTION_AUTO_REFRESH_MS = 30_000;
export const EXECUTION_LONG_RUNNING_MS = 30 * 60 * 1000;

export const ACTIVE_EXECUTION_STATUSES = new Set([
  "RUNNING",
  "STARTED",
  "PENDING",
  "IN_PROGRESS",
  "QUEUED",
  "DISPATCHED",
  "ACKED",
  "PACKAGING",
]);
export const PAUSABLE_DISPATCH_STATUSES = new Set(["DISPATCHED", "ACKED", "RUNNING"]);

export type ExecutionStatusFilter =
  | "all"
  | "active"
  | "long_running"
  | "failed"
  | "paused"
  | "succeeded"
  | "canceled";

export const EXECUTION_STATUS_FILTERS: { id: ExecutionStatusFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "active", label: "活跃" },
  { id: "long_running", label: "长尾" },
  { id: "failed", label: "失败" },
  { id: "paused", label: "暂停" },
  { id: "succeeded", label: "成功" },
  { id: "canceled", label: "取消" },
];

export interface ExecutionWindow {
  createdFrom: string;
  createdTo: string;
}

/**
 * Pins the query window once per fetch round. A round may paginate through
 * multiple cursor pages; refetching computes a fresh window.
 */
export function computeExecutionWindow(rangeHours: number, nowMs = Date.now()): ExecutionWindow {
  const to = new Date(nowMs);
  const from = new Date(nowMs - rangeHours * 60 * 60 * 1000);
  return { createdFrom: from.toISOString(), createdTo: to.toISOString() };
}

export function isActiveExecution(status: string): boolean {
  return ACTIVE_EXECUTION_STATUSES.has(status.toUpperCase());
}

export function isFailedExecution(status: string): boolean {
  const normalized = status.toUpperCase();
  return normalized === "FAILED" || normalized === "ERROR";
}

export function isCanceledExecution(status: string): boolean {
  const normalized = status.toUpperCase();
  return normalized === "CANCELED" || normalized === "CANCELLED";
}

export function canPauseDispatch(status: string): boolean {
  return PAUSABLE_DISPATCH_STATUSES.has(status.toUpperCase());
}

export function isLongRunningExecution(
  item: Record<string, unknown>,
  nowMs = Date.now(),
): boolean {
  if (!isActiveExecution(String(item.status ?? ""))) return false;
  const createdAt = Date.parse(String(item.createdAt ?? ""));
  return Number.isFinite(createdAt) && nowMs - createdAt > EXECUTION_LONG_RUNNING_MS;
}

export interface ExecutionSummary {
  total: number;
  active: number;
  longRunning: number;
  failed: number;
  paused: number;
  succeeded: number;
  canceled: number;
}

export function summarizeExecutions(
  items: Record<string, unknown>[],
  nowMs = Date.now(),
): ExecutionSummary {
  const summary: ExecutionSummary = {
    total: items.length,
    active: 0,
    longRunning: 0,
    failed: 0,
    paused: 0,
    succeeded: 0,
    canceled: 0,
  };
  for (const item of items) {
    const status = String(item.status ?? "").toUpperCase();
    if (isActiveExecution(status)) {
      summary.active += 1;
      if (isLongRunningExecution(item, nowMs)) summary.longRunning += 1;
    } else if (isFailedExecution(status)) {
      summary.failed += 1;
    } else if (status === "PAUSED") {
      summary.paused += 1;
    } else if (status === "SUCCEEDED") {
      summary.succeeded += 1;
    } else if (isCanceledExecution(status)) {
      summary.canceled += 1;
    }
  }
  return summary;
}

export function filterExecutions(
  items: Record<string, unknown>[],
  statusFilter: ExecutionStatusFilter,
  keyword: string,
  agentLabelOf: (agentId: number) => string,
  nowMs = Date.now(),
): Record<string, unknown>[] {
  const search = keyword.trim().toLowerCase();
  return items.filter((item) => {
    const status = String(item.status ?? "").toUpperCase();
    if (statusFilter === "active" && !isActiveExecution(status)) return false;
    if (statusFilter === "long_running") {
      if (!isLongRunningExecution(item, nowMs)) return false;
    }
    if (statusFilter === "failed" && !isFailedExecution(status)) return false;
    if (statusFilter === "paused" && status !== "PAUSED") return false;
    if (statusFilter === "succeeded" && status !== "SUCCEEDED") return false;
    if (statusFilter === "canceled" && !isCanceledExecution(status)) return false;
    if (!search) return true;
    const rawAgentId = item.agentId;
    const agentId =
      typeof rawAgentId === "number" && Number.isFinite(rawAgentId)
        ? rawAgentId
        : typeof rawAgentId === "string" &&
            rawAgentId.trim() !== "" &&
            Number.isFinite(Number(rawAgentId))
          ? Number(rawAgentId)
          : undefined;
    const agentLabel = agentId !== undefined ? `${agentLabelOf(agentId)} ${agentId}` : "";
    return [String(item.dispatchId ?? ""), String(item.workitemId ?? ""), status, agentLabel]
      .join(" ")
      .toLowerCase()
      .includes(search);
  });
}
