import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "./Text";
import { callToolRpc, type ToolDescriptor } from "../shared/contracts";
import {
  Badge,
  Button,
  Card,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Row,
  SearchInput,
  SectionHeader,
  textStyle,
} from "./components";
import { ToolRunner } from "./ToolRunner";
import { DispatchInspectorModal, type DispatchInspectorTab } from "./DispatchInspector";
import {
  asNumber,
  asRecord,
  asString,
  errorMessage,
  formatDateTime,
  listItems,
} from "./lib";
import { useWorkspaceNameMaps } from "./workspace-names";
import { useI18n } from "./i18n";
import { awKey, useDebouncedValue } from "./query";
import { useAwScope } from "./scope";
import {
  EXECUTION_AUTO_REFRESH_MS,
  EXECUTION_LONG_RUNNING_MS,
  EXECUTION_MAX_PAGES,
  EXECUTION_PAGE_SIZE,
  EXECUTION_RANGES,
  EXECUTION_STATUS_FILTERS,
  computeExecutionWindow,
  filterExecutions,
  isActiveExecution,
  type ExecutionStatusFilter,
} from "./executions/model";

function formatAge(
  milliseconds: number,
  t: (text: string, values?: Record<string, string | number | boolean>) => string,
): string {
  const minutes = Math.max(1, Math.floor(milliseconds / 60_000));
  if (minutes < 60) return t("{{minutes}} 分钟", { minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("{{hours}} 小时", { hours });
  return t("{{days}} 天", { days: Math.floor(hours / 24) });
}

function Metric({
  label,
  value,
  tone,
  theme,
  active = false,
  onPress,
}: {
  label: string;
  value: number;
  tone: "default" | "success" | "warning" | "danger" | "accent";
  theme: PluginTheme;
  active?: boolean;
  onPress?: () => void;
}) {
  const { t } = useI18n();
  const color =
    tone === "success"
      ? theme.colors.statusSuccess
      : tone === "warning"
        ? theme.colors.statusWarning
        : tone === "danger"
          ? theme.colors.statusDanger
          : tone === "accent"
            ? theme.colors.accent
            : theme.colors.foregroundMuted;
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={onPress ? t("查看{{label}}", { label: t(label) }) : undefined}
      accessibilityState={onPress ? { selected: active } : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: 76,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: active ? theme.colors.accent : theme.colors.border,
        backgroundColor: active ? theme.colors.surface2 : theme.colors.surface0,
        gap: 3,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
        <Text style={{ color: theme.colors.foreground, fontSize: 17, fontWeight: "600" }}>
          {value}
        </Text>
      </View>
      <Text style={textStyle(theme, 10, true)}>{label}</Text>
    </Pressable>
  );
}

export function ExecutionsSection({
  workspaceId,
  theme,
  compact,
  tools,
  onOpenWorkitem,
}: {
  workspaceId: number;
  theme: PluginTheme;
  compact: boolean;
  tools: ToolDescriptor[];
  onOpenWorkitem?: (workitemId: number) => void;
}) {
  const call = useRpc(callToolRpc);
  const { t } = useI18n();
  const { scope } = useAwScope();
  const [rangeHours, setRangeHours] = useState(24 * 7);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [statusFilter, setStatusFilter] = useState<ExecutionStatusFilter>("all");
  const [keyword, setKeyword] = useState("");
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [runner, setRunner] = useState<{
    tool: ToolDescriptor;
    preset: Record<string, unknown>;
  } | null>(null);
  const [inspector, setInspector] = useState<{
    mode: DispatchInspectorTab;
    dispatchId: number;
    workitemId?: number;
    status?: string;
  } | null>(null);
  const { agentNames } = useWorkspaceNameMaps(workspaceId);
  const toolMap = useMemo(() => new Map(tools.map((tool) => [tool.name, tool])), [tools]);
  const toolReady = toolMap.has("autowonder.list_workitem_executions");
  const debouncedKeyword = useDebouncedValue(keyword, 300);

  const query = useQuery({
    queryKey: awKey(scope, workspaceId, "executions", rangeHours),
    queryFn: async () => {
      // Compute the window inside the query function so every refresh pins a
      // fresh window, while all cursor pages of one round share it.
      const window = computeExecutionWindow(rangeHours, Date.now());
      const items: Record<string, unknown>[] = [];
      let cursor: string | undefined;
      let truncated = false;
      for (let page = 0; page < EXECUTION_MAX_PAGES; page += 1) {
        const response = await call({
          name: "autowonder.list_workitem_executions",
          arguments: {
            workspaceId,
            ...window,
            size: EXECUTION_PAGE_SIZE,
            ...(cursor ? { cursor } : {}),
          },
        });
        if (response.isError) {
          throw new Error(response.contentText ?? t("执行记录加载失败"));
        }
        items.push(...listItems(response.data));
        const nextCursor = asString(asRecord(response.data).nextCursor);
        if (!nextCursor) break;
        cursor = nextCursor;
        if (page === EXECUTION_MAX_PAGES - 1) truncated = true;
      }
      return { items, truncated, window };
    },
    enabled: toolReady,
    retry: 1,
    refetchInterval: autoRefresh ? EXECUTION_AUTO_REFRESH_MS : false,
  });

  const items = query.data?.items ?? [];
  const summary = useMemo(() => {
    const counts = {
      total: items.length,
      active: 0,
      longRunning: 0,
      failed: 0,
      paused: 0,
      succeeded: 0,
      canceled: 0,
    };
    const now = Date.now();
    for (const item of items) {
      const status = asString(item.status).toUpperCase();
      if (isActiveExecution(status)) {
        counts.active += 1;
        const createdAt = Date.parse(asString(item.createdAt));
        if (Number.isFinite(createdAt) && now - createdAt > EXECUTION_LONG_RUNNING_MS) {
          counts.longRunning += 1;
        }
      } else if (status === "FAILED") {
        counts.failed += 1;
      } else if (status === "PAUSED") {
        counts.paused += 1;
      } else if (status === "SUCCEEDED") {
        counts.succeeded += 1;
      } else if (status === "CANCELED") {
        counts.canceled += 1;
      }
    }
    return counts;
  }, [items]);

  const filtered = useMemo(
    () =>
      filterExecutions(
        items,
        statusFilter,
        debouncedKeyword,
        (agentId) => agentNames.get(agentId) ?? "",
        Date.now(),
      ),
    [items, statusFilter, debouncedKeyword, agentNames],
  );
  const hasActiveFilters = statusFilter !== "all" || keyword.trim() !== "";
  const window = query.data?.window;

  function openTool(name: string, preset: Record<string, unknown>) {
    const tool = toolMap.get(name);
    if (!tool) return;
    setRunner({ tool, preset: { workspaceId, ...preset } });
  }

  function clearFilters() {
    setStatusFilter("all");
    setKeyword("");
  }

  return (
    <View style={{ gap: 12 }}>
      <SectionHeader
        title="执行监控"
        subtitle={
          window
            ? `${t("{{start}} 至 {{end}}", {
                start: window.createdFrom.slice(0, 10),
                end: window.createdTo.slice(0, 10),
              })} · ${t("已加载 {{count}} 条", { count: items.length })}${
                query.data?.truncated
                  ? t("（最多 500 条，缩小时间范围可查看更多）")
                  : ""
              }`
            : t("读取执行记录…")
        }
        theme={theme}
      />

      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 8,
          padding: 10,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        }}
      >
        <Metric
          label="总数"
          value={summary.total}
          tone="default"
          theme={theme}
          active={statusFilter === "all"}
          onPress={() => setStatusFilter("all")}
        />
        <Metric
          label="活跃"
          value={summary.active}
          tone="accent"
          theme={theme}
          active={statusFilter === "active"}
          onPress={() => setStatusFilter((current) => (current === "active" ? "all" : "active"))}
        />
        <Metric
          label="长尾 > 30 分钟"
          value={summary.longRunning}
          tone="warning"
          theme={theme}
          active={statusFilter === "long_running"}
          onPress={() =>
            setStatusFilter((current) => (current === "long_running" ? "all" : "long_running"))
          }
        />
        <Metric
          label="失败"
          value={summary.failed}
          tone="danger"
          theme={theme}
          active={statusFilter === "failed"}
          onPress={() => setStatusFilter((current) => (current === "failed" ? "all" : "failed"))}
        />
        <Metric
          label="暂停"
          value={summary.paused}
          tone="warning"
          theme={theme}
          active={statusFilter === "paused"}
          onPress={() => setStatusFilter((current) => (current === "paused" ? "all" : "paused"))}
        />
        <Metric
          label="成功"
          value={summary.succeeded}
          tone="success"
          theme={theme}
          active={statusFilter === "succeeded"}
          onPress={() =>
            setStatusFilter((current) => (current === "succeeded" ? "all" : "succeeded"))
          }
        />
        <Metric
          label="取消"
          value={summary.canceled}
          tone="default"
          theme={theme}
          active={statusFilter === "canceled"}
          onPress={() =>
            setStatusFilter((current) => (current === "canceled" ? "all" : "canceled"))
          }
        />
      </View>

      <Row gap={6}>
        {EXECUTION_RANGES.map((range) => (
          <Chip
            key={range.hours}
            label={range.label}
            active={rangeHours === range.hours}
            theme={theme}
            onPress={() => setRangeHours(range.hours)}
          />
        ))}
        <Chip
          label={autoRefresh ? "自动刷新 30s" : "自动刷新关闭"}
          active={autoRefresh}
          theme={theme}
          onPress={() => setAutoRefresh((value) => !value)}
        />
      </Row>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <View style={{ flexGrow: 1, minWidth: compact ? 170 : 220, maxWidth: 360 }}>
          <SearchInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索派发 ID、工单 ID、数字员工…"
            theme={theme}
          />
        </View>
        {hasActiveFilters ? (
          <Button label="清空筛选" theme={theme} compact icon="X" onPress={clearFilters} />
        ) : null}
      </View>

      <Row gap={6}>
        {EXECUTION_STATUS_FILTERS.map((filter) => (
          <Chip
            key={filter.id}
            label={filter.label}
            active={statusFilter === filter.id}
            theme={theme}
            onPress={() => setStatusFilter(filter.id)}
          />
        ))}
      </Row>

      {!toolReady ? (
        <ErrorBox
          error={new Error(
            t("工具 {{tool}} 不可用", { tool: "autowonder.list_workitem_executions" }),
          )}
          theme={theme}
        />
      ) : query.isLoading ? (
        <Loading theme={theme} label={t("读取执行记录…")} />
      ) : query.error ? (
        <ErrorBox error={query.error} theme={theme} onRetry={() => void query.refetch()} />
      ) : filtered.length === 0 ? (
        <Empty
          title="暂无执行记录"
          hint={
            items.length > 0
              ? "调整状态筛选或搜索词。"
              : "该时间范围内没有工单派发。"
          }
          theme={theme}
          action={
            hasActiveFilters ? (
              <Button label="清空筛选" theme={theme} compact onPress={clearFilters} />
            ) : undefined
          }
        />
      ) : (
        <View style={{ gap: 8 }}>
          {filtered.map((item) => {
            const dispatchId = asNumber(item.dispatchId);
            const workitemId = asNumber(item.workitemId);
            const agentId = asNumber(item.agentId);
            const status = asString(item.status);
            const active = isActiveExecution(status);
            const createdAt = Date.parse(asString(item.createdAt));
            const age = Number.isFinite(createdAt) ? Date.now() - createdAt : undefined;
            const longRunning = active && age !== undefined && age > EXECUTION_LONG_RUNNING_MS;
            const agentLabel =
              agentId !== undefined
                ? `${agentNames.get(agentId) ?? t("数字员工")} #${agentId}`
                : "—";
            const rowKey = String(dispatchId ?? `${workitemId}-${asString(item.createdAt)}`);
            const rowExpanded = expandedRow === rowKey;
            const canPause =
              active &&
              dispatchId !== undefined &&
              workitemId !== undefined &&
              toolMap.has("autowonder.pause_dispatch");
            const hasMoreActions =
              canPause ||
              (dispatchId !== undefined &&
                (toolMap.has("autowonder.get_dispatch_runtime_trace") ||
                  toolMap.has("autowonder.get_dispatch_activities") ||
                  toolMap.has("autowonder.get_dispatch_diagnostics"))) ||
              (workitemId !== undefined &&
                toolMap.has("autowonder.get_delivery_recovery"));
            return (
              <View
                key={rowKey}
                style={{
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  borderRadius: 9,
                  backgroundColor: theme.colors.surface1,
                  padding: 11,
                  gap: 7,
                }}
              >
                <Row gap={8}>
                  <Badge label={status || "—"} theme={theme} />
                  {longRunning ? <Badge label="长尾" theme={theme} tone="warning" /> : null}
                  <Text
                    numberOfLines={1}
                    style={{ color: theme.colors.foreground, fontSize: 13, flex: 1 }}
                  >
                    {t("工单 #{{workitem}} · 派发 #{{dispatch}}", {
                      workitem: String(workitemId ?? "—"),
                      dispatch: String(dispatchId ?? "—"),
                    })}
                  </Text>
                  <Text style={textStyle(theme, 11, true)}>
                    {formatDateTime(item.createdAt)}
                  </Text>
                </Row>
                <Row gap={8}>
                  <Text style={textStyle(theme, 11, true)}>
                    {t("数字员工：{{name}}", { name: agentLabel })}
                  </Text>
                  {active && age !== undefined ? (
                    <Text style={{ color: theme.colors.statusWarning, fontSize: 11 }}>
                      {t("已运行 {{age}}", { age: formatAge(age, t) })}
                    </Text>
                  ) : null}
                </Row>
                <Row gap={6}>
                  <Button
                    label="工单"
                    theme={theme}
                    compact={compact}
                    icon="ArrowRight"
                    disabled={workitemId === undefined || !onOpenWorkitem}
                    onPress={() => {
                      if (workitemId !== undefined) onOpenWorkitem?.(workitemId);
                    }}
                  />
                  <Button
                    label="活动"
                    theme={theme}
                    compact={compact}
                    icon="Activity"
                    disabled={
                      !toolMap.has("autowonder.get_dispatch_activities") ||
                      dispatchId === undefined
                    }
                    onPress={() => {
                      if (dispatchId !== undefined) {
                        setInspector({ mode: "activities", dispatchId, workitemId, status });
                      }
                    }}
                  />
                  <Button
                    label="诊断"
                    theme={theme}
                    compact={compact}
                    icon="Stethoscope"
                    disabled={
                      !toolMap.has("autowonder.get_dispatch_diagnostics") ||
                      dispatchId === undefined
                    }
                    onPress={() => {
                      if (dispatchId !== undefined) {
                        setInspector({ mode: "diagnostics", dispatchId, workitemId, status });
                      }
                    }}
                  />
                  {hasMoreActions ? (
                    <Button
                      label={rowExpanded ? "收起" : "更多"}
                      theme={theme}
                      compact={compact}
                      icon={rowExpanded ? "ChevronUp" : "ChevronDown"}
                      onPress={() =>
                        setExpandedRow((current) => (current === rowKey ? null : rowKey))
                      }
                    />
                  ) : null}
                </Row>
                {rowExpanded ? (
                  <Row gap={6}>
                    <Button
                      label="轨迹"
                      theme={theme}
                      compact={compact}
                      icon="Route"
                      disabled={
                        !toolMap.has("autowonder.get_dispatch_runtime_trace") ||
                        dispatchId === undefined
                      }
                      onPress={() => {
                        if (dispatchId !== undefined) {
                          setInspector({ mode: "trace", dispatchId, workitemId, status });
                        }
                      }}
                    />
                    {canPause ? (
                      <Button
                        label="暂停"
                        theme={theme}
                        compact={compact}
                        icon="Pause"
                        onPress={() => {
                          if (dispatchId !== undefined && workitemId !== undefined) {
                            openTool("autowonder.pause_dispatch", { dispatchId, workitemId });
                          }
                        }}
                      />
                    ) : null}
                    <Button
                      label="恢复信息"
                      theme={theme}
                      compact={compact}
                      icon="RotateCcw"
                      disabled={
                        !toolMap.has("autowonder.get_delivery_recovery") ||
                        workitemId === undefined
                      }
                      onPress={() =>
                        openTool("autowonder.get_delivery_recovery", { workitemId })
                      }
                    />
                  </Row>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      {runner ? (
        <ToolRunner
          open
          tool={runner.tool}
          preset={runner.preset}
          theme={theme}
          onClose={() => setRunner(null)}
        />
      ) : null}

      {inspector ? (
        <DispatchInspectorModal
          open
          initialTab={inspector.mode}
          workspaceId={workspaceId}
          dispatchId={inspector.dispatchId}
          workitemId={inspector.workitemId}
          status={inspector.status}
          theme={theme}
          onClose={() => setInspector(null)}
        />
      ) : null}
    </View>
  );
}
