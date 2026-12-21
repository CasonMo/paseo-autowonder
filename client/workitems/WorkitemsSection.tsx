import { useSettings } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useMemo, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { Text } from "../Text";
import { useI18n } from "../i18n";
import {
  autowonderSettings,
  WORKITEMS_PER_STATUS,
  type ToolDescriptor,
} from "../../shared/contracts";
import {
  Button,
  Empty,
  ErrorBox,
  Loading,
  Row,
  SectionHeader,
  textStyle,
} from "../components";
import { useDebouncedValue } from "../query";
import { ToolRunner } from "../ToolRunner";
import {
  asString,
  errorMessage,
  statusCategoryLabel,
} from "../lib";
import {
  BOARD_COLUMNS,
  boardCategories,
  clearWorkitemFilters,
  computeRiskCounts,
  filterWorkitems,
  groupByStatusCategory,
  hasActiveWorkitemFilters,
  type MineTab,
  type RiskFilter,
  type StatusFilter,
  type TypeFilter,
  type WorkitemViewMode,
} from "./model";
import { StatusColumn, WorkitemListRow } from "./WorkitemRows";
import { WorkitemFilters } from "./WorkitemFilters";
import { useWorkitemsData } from "./useWorkitemsData";

export function WorkitemsSection({
  workspaceId,
  theme,
  compact,
  tools,
  onOpenDetail,
  initialStatusFilter,
  initialRiskFilter,
  initialMineTab,
  initialKeyword,
}: {
  workspaceId: number;
  theme: PluginTheme;
  compact: boolean;
  tools: ToolDescriptor[];
  onOpenDetail: (item: Record<string, unknown>) => void;
  initialStatusFilter?: StatusFilter;
  initialRiskFilter?: RiskFilter | null;
  initialMineTab?: MineTab;
  initialKeyword?: string;
}) {
  const { t } = useI18n();
  const settings = useSettings(autowonderSettings);
  const [mineTab, setMineTab] = useState<MineTab>(initialMineTab ?? "all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [keyword, setKeyword] = useState(initialKeyword ?? "");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialStatusFilter ?? "all");
  const [riskFilter, setRiskFilter] = useState<RiskFilter | null>(initialRiskFilter ?? null);
  const [showCanceled, setShowCanceled] = useState(initialStatusFilter === "CANCELED");
  const [viewMode, setViewMode] = useState<WorkitemViewMode>(compact ? "list" : "board");
  const [contentWidth, setContentWidth] = useState(0);
  const [runner, setRunner] = useState<{
    tool: ToolDescriptor;
    preset: Record<string, unknown>;
  } | null>(null);
  const { height: windowHeight } = useWindowDimensions();
  const debouncedKeyword = useDebouncedValue(keyword, 300);
  const toolMap = useMemo(() => new Map(tools.map((tool) => [tool.name, tool])), [tools]);
  const toolReady = toolMap.has("autowonder.list_workitems");
  const includeCanceled = showCanceled || statusFilter === "CANCELED";
  const riskEnabled = settings.status !== "ready" || settings.values.riskRadarEnabled;

  const data = useWorkitemsData({
    workspaceId,
    toolReady,
    mineTab,
    typeFilter,
    keyword: debouncedKeyword,
    includeCanceled,
  });
  const riskCounts = useMemo(() => computeRiskCounts(data.mergedItems), [data.mergedItems]);
  const filteredItems = useMemo(
    () => filterWorkitems(data.mergedItems, { riskFilter, statusFilter }),
    [data.mergedItems, riskFilter, statusFilter],
  );
  const grouped = useMemo(() => groupByStatusCategory(filteredItems), [filteredItems]);
  const hasCategoryAtLimit = useMemo(() => {
    const groups = groupByStatusCategory(data.mergedItems);
    return [...groups.values()].some((items) => items.length >= WORKITEMS_PER_STATUS);
  }, [data.mergedItems]);
  const hasActiveFilters = hasActiveWorkitemFilters({
    mineTab,
    typeFilter,
    keyword,
    riskFilter,
    statusFilter,
    showCanceled,
  });
  const categories = boardCategories(showCanceled, statusFilter);
  const columnWidth = compact
    ? 272
    : contentWidth > 0
      ? Math.max(210, Math.floor((contentWidth - (categories.length - 1) * 10) / categories.length))
      : 218;
  const columnHeight = Math.max(
    compact ? 400 : 430,
    windowHeight - (compact ? 320 : 330),
  );

  function clearFilters() {
    const cleared = clearWorkitemFilters();
    setMineTab(cleared.mineTab);
    setTypeFilter(cleared.typeFilter);
    setKeyword(cleared.keyword);
    setRiskFilter(cleared.riskFilter);
    setStatusFilter(cleared.statusFilter);
    setShowCanceled(cleared.showCanceled);
  }

  function updateCanceled(value: boolean) {
    setShowCanceled(value);
    if (!value && statusFilter === "CANCELED") setStatusFilter("all");
  }

  function updateStatusFilter(next: StatusFilter) {
    setStatusFilter(next);
    if (next === "CANCELED") setShowCanceled(true);
  }

  function openCreate() {
    const tool = toolMap.get("autowonder.create_workitem");
    if (!tool) return;
    setRunner({ tool, preset: { workspaceId } });
  }

  const empty = (
    <Empty
      title="暂无工单"
      hint={
        hasActiveFilters
          ? "切换筛选条件或清空筛选。"
          : "切换工作区或新建一张工单。"
      }
      theme={theme}
      action={
        hasActiveFilters ? (
          <Button label="清空筛选" theme={theme} compact onPress={clearFilters} />
        ) : undefined
      }
    />
  );

  return (
    <View style={{ gap: 10 }} onLayout={(event) => setContentWidth(event.nativeEvent.layout.width)}>
      <SectionHeader
        title="工单"
        subtitle={`${t("已加载 {{count}} 条", { count: filteredItems.length })} · ${t(
          "每个状态最多 {{limit}} 条",
          { limit: WORKITEMS_PER_STATUS },
        )}${hasCategoryAtLimit ? t("，可搜索缩小范围") : ""}`}
        theme={theme}
        trailing={
          <Button
            label="新建工单"
            theme={theme}
            tone="primary"
            compact={compact}
            icon="Plus"
            disabled={!toolMap.has("autowonder.create_workitem")}
            onPress={openCreate}
          />
        }
      />

      <WorkitemFilters
        theme={theme}
        compact={compact}
        riskEnabled={riskEnabled}
        riskCounts={riskCounts}
        mineTab={mineTab}
        typeFilter={typeFilter}
        keyword={keyword}
        riskFilter={riskFilter}
        statusFilter={statusFilter}
        showCanceled={showCanceled}
        viewMode={viewMode}
        hasActiveFilters={hasActiveFilters}
        onMineTabChange={setMineTab}
        onTypeFilterChange={setTypeFilter}
        onKeywordChange={setKeyword}
        onRiskFilterChange={setRiskFilter}
        onStatusFilterChange={updateStatusFilter}
        onShowCanceledChange={updateCanceled}
        onClear={clearFilters}
        onViewModeChange={setViewMode}
      />

      {!toolReady ? (
        <ErrorBox
          error={new Error(t("工具 {{tool}} 不可用", { tool: "autowonder.list_workitems" }))}
          theme={theme}
        />
      ) : viewMode === "list" ? (
        <>
          {data.failedStates.length > 0 ? (
            <View style={{ gap: 6 }}>
              {data.failedStates.map((state) => (
                <View
                  key={state.category}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    padding: 9,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: theme.colors.statusDanger,
                    backgroundColor: theme.colors.surface1,
                  }}
                >
                  <Text style={{ flex: 1, color: theme.colors.statusDanger, fontSize: 12 }}>
                    {t("{{status}}加载失败：{{error}}", {
                      status: t(statusCategoryLabel(state.category)),
                      error: errorMessage(state.error),
                    })}
                  </Text>
                  <Button
                    label={state.fetching ? "加载中…" : "重试"}
                    theme={theme}
                    compact
                    disabled={state.fetching}
                    onPress={() => data.retryCategory(state.category)}
                  />
                </View>
              ))}
            </View>
          ) : null}
          {data.anyLoading && data.mergedItems.length === 0 && data.failedStates.length === 0 ? (
            <Loading theme={theme} label="读取工单看板…" />
          ) : null}
          {filteredItems.length > 0 ? (
            <View style={{ gap: 7 }}>
              {filteredItems.map((item) => (
                <WorkitemListRow
                  key={String(item.id)}
                  item={item}
                  theme={theme}
                  onOpenDetail={onOpenDetail}
                />
              ))}
            </View>
          ) : !data.anyLoading && data.failedStates.length === 0 ? (
            empty
          ) : null}
        </>
      ) : !data.anyLoading && data.failedStates.length === 0 && filteredItems.length === 0 ? (
        empty
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
            {categories.map((category) => {
              const state = data.categoryStates.find((entry) => entry.category === category);
              const label =
                BOARD_COLUMNS.find((column) => column.category === category)?.label ??
                statusCategoryLabel(category);
              return (
                <StatusColumn
                  key={category}
                  category={category}
                  label={label}
                  items={grouped.get(category) ?? []}
                  theme={theme}
                  compact={compact}
                  width={columnWidth}
                  height={columnHeight}
                  loading={state?.loading ?? false}
                  error={state?.error ?? null}
                  fetching={state?.fetching ?? false}
                  onRetry={() => {
                    if (state) data.retryCategory(state.category);
                  }}
                  onOpenDetail={onOpenDetail}
                />
              );
            })}
          </View>
        </ScrollView>
      )}

      <Text translate={false} style={textStyle(theme, 10, true)}>
        {t(
          "每个状态最多展示 {{limit}} 条工单（按工单 ID 倒序）；更早的工单不会出现在看板或变化提示中。",
          { limit: WORKITEMS_PER_STATUS },
        )}
        {keyword.trim() !== debouncedKeyword.trim() ? ` · ${t("搜索中…")}` : ""}
      </Text>

      {runner ? (
        <ToolRunner
          open
          tool={runner.tool}
          preset={runner.preset}
          theme={theme}
          onClose={() => setRunner(null)}
        />
      ) : null}
    </View>
  );
}
