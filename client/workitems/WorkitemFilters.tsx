import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "../Text";
import { Button, Chip, IconButton, Row, SearchInput, textStyle } from "../components";
import { useI18n } from "../i18n";
import { statusCategoryLabel, workTypeLabel } from "../lib";
import {
  COMMON_MINE_TABS,
  MINE_TABS,
  RISK_DEFS,
  STATUS_FILTERS,
  TYPE_FILTERS,
  activeWorkitemFilterCount,
  type MineTab,
  type RiskFilter,
  type StatusFilter,
  type TypeFilter,
  type WorkitemViewMode,
} from "./model";

function ConditionPill({
  label,
  theme,
  onRemove,
}: {
  label: string;
  theme: PluginTheme;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("移除筛选条件：{{label}}", { label })}
      onPress={onRemove}
      style={({ pressed }) => ({
        minHeight: 32,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface2,
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ color: theme.colors.foreground, fontSize: 12 }}>{label}</Text>
      <Icon name="X" size={12} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

function FilterToggle({
  label,
  count,
  expanded,
  compact,
  theme,
  onPress,
}: {
  label: string;
  count: number;
  expanded: boolean;
  compact: boolean;
  theme: PluginTheme;
  onPress: () => void;
}) {
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded }}
      hitSlop={6}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: compact ? 36 : 36,
        paddingHorizontal: compact ? 8 : 11,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: expanded || count > 0 || focused ? theme.colors.accent : theme.colors.border,
        backgroundColor: expanded || count > 0 ? theme.colors.surface2 : theme.colors.surface1,
        flexDirection: "row",
        alignItems: "center",
        gap: compact ? 4 : 6,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Icon
        name="Filter"
        size={14}
        color={count > 0 ? theme.colors.accent : theme.colors.foregroundMuted}
      />
      <Text
        style={{
          color: count > 0 ? theme.colors.foreground : theme.colors.foregroundMuted,
          fontSize: 12,
          fontWeight: count > 0 ? "600" : "400",
        }}
      >
        {count > 0 ? t("筛选 {{count}}", { count }) : t("筛选")}
      </Text>
      <Icon
        name={expanded ? "ChevronUp" : "ChevronDown"}
        size={13}
        color={theme.colors.foregroundMuted}
      />
    </Pressable>
  );
}

export function WorkitemFilters({
  theme,
  compact,
  riskEnabled,
  riskCounts,
  mineTab,
  typeFilter,
  keyword,
  riskFilter,
  statusFilter,
  showCanceled,
  viewMode,
  hasActiveFilters,
  onMineTabChange,
  onTypeFilterChange,
  onKeywordChange,
  onRiskFilterChange,
  onStatusFilterChange,
  onShowCanceledChange,
  onClear,
  onViewModeChange,
}: {
  theme: PluginTheme;
  compact: boolean;
  riskEnabled: boolean;
  riskCounts: Record<RiskFilter, number>;
  mineTab: MineTab;
  typeFilter: TypeFilter;
  keyword: string;
  riskFilter: RiskFilter | null;
  statusFilter: StatusFilter;
  showCanceled: boolean;
  viewMode: WorkitemViewMode;
  hasActiveFilters: boolean;
  onMineTabChange: (tab: MineTab) => void;
  onTypeFilterChange: (filter: TypeFilter) => void;
  onKeywordChange: (keyword: string) => void;
  onRiskFilterChange: (filter: RiskFilter | null) => void;
  onStatusFilterChange: (filter: StatusFilter) => void;
  onShowCanceledChange: (value: boolean) => void;
  onClear: () => void;
  onViewModeChange: (mode: WorkitemViewMode) => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const filterCount = activeWorkitemFilterCount({
    mineTab,
    typeFilter,
    riskFilter,
    statusFilter,
    showCanceled,
  });
  const commonTabs = MINE_TABS.filter(
    (tab) => COMMON_MINE_TABS.includes(tab.id) || tab.id === mineTab,
  );
  const riskLabel = riskFilter
    ? `${t(RISK_DEFS.find((risk) => risk.id === riskFilter)?.label ?? riskFilter)} ${
        riskCounts[riskFilter]
      }`
    : "";
  const hasCondition =
    typeFilter !== "all" ||
    statusFilter !== "all" ||
    riskFilter !== null ||
    showCanceled ||
    keyword.trim() !== "";

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: compact ? 6 : 8 }}>
        <View style={{ flex: 1, minWidth: 0, maxWidth: compact ? undefined : 380 }}>
          <SearchInput
            value={keyword}
            onChangeText={onKeywordChange}
            placeholder="搜索工单 ID 或标题…"
            theme={theme}
          />
        </View>
        <IconButton
          label={viewMode === "board" ? "切换到列表" : "切换到看板"}
          icon={viewMode === "board" ? "List" : "LayoutGrid"}
          theme={theme}
          size={compact ? 38 : 36}
          onPress={() => onViewModeChange(viewMode === "board" ? "list" : "board")}
        />
        <FilterToggle
          label={filterCount > 0 ? t("筛选 {{count}}", { count: filterCount }) : t("筛选")}
          count={filterCount}
          expanded={expanded}
          compact={compact}
          theme={theme}
          onPress={() => setExpanded((value) => !value)}
        />
      </View>

      <Row gap={6}>
        {commonTabs.map((tab) => (
          <Chip
            key={tab.id}
            label={tab.label}
            active={mineTab === tab.id}
            theme={theme}
            onPress={() => onMineTabChange(tab.id)}
          />
        ))}
      </Row>

      {hasCondition || hasActiveFilters ? (
        <Row gap={6}>
          {keyword.trim() !== "" ? (
            <ConditionPill
              label={`${t("搜索")}: ${
                keyword.trim().length > 18 ? `${keyword.trim().slice(0, 17)}…` : keyword.trim()
              }`}
              theme={theme}
              onRemove={() => onKeywordChange("")}
            />
          ) : null}
          {typeFilter !== "all" ? (
            <ConditionPill
              label={`${t("类型")}: ${t(workTypeLabel(typeFilter))}`}
              theme={theme}
              onRemove={() => onTypeFilterChange("all")}
            />
          ) : null}
          {statusFilter !== "all" ? (
            <ConditionPill
              label={`${t("状态")}: ${t(statusCategoryLabel(statusFilter))}`}
              theme={theme}
              onRemove={() => onStatusFilterChange("all")}
            />
          ) : null}
          {riskFilter ? (
            <ConditionPill
              label={`${t("风险")}: ${riskLabel}`}
              theme={theme}
              onRemove={() => onRiskFilterChange(null)}
            />
          ) : null}
          {showCanceled ? (
            <ConditionPill
              label={t("显示已取消")}
              theme={theme}
              onRemove={() => onShowCanceledChange(false)}
            />
          ) : null}
          {hasActiveFilters ? (
            <Button label="清空筛选" theme={theme} compact icon="X" onPress={onClear} />
          ) : null}
        </Row>
      ) : null}

      {expanded ? (
        <View
          style={{
            borderWidth: 1,
            borderColor: theme.colors.border,
            borderRadius: 10,
            backgroundColor: theme.colors.surface1,
            padding: 11,
            gap: 10,
          }}
        >
          {riskEnabled ? (
            <View style={{ gap: 6 }}>
              <Row gap={8}>
                <Text style={textStyle(theme, 11, true)}>{t("风险雷达")}</Text>
                <Text translate={false} style={textStyle(theme, 10, true)}>
                  {t("基于当前已加载工单，点选可筛选")}
                </Text>
                {riskFilter ? (
                  <Button
                    label="清除"
                    theme={theme}
                    compact
                    icon="X"
                    onPress={() => onRiskFilterChange(null)}
                  />
                ) : null}
              </Row>
              <Row gap={6}>
                {RISK_DEFS.map((risk) => (
                  <Chip
                    key={risk.id}
                    label={`${t(risk.label)} ${riskCounts[risk.id]}`}
                    active={riskFilter === risk.id}
                    disabled={riskCounts[risk.id] === 0 && riskFilter !== risk.id}
                    onPress={() =>
                      onRiskFilterChange(riskFilter === risk.id ? null : risk.id)
                    }
                    theme={theme}
                  />
                ))}
              </Row>
            </View>
          ) : null}

          <View style={{ gap: 6 }}>
            <Text style={textStyle(theme, 11, true)}>{t("个人范围")}</Text>
            <Row gap={6}>
              {MINE_TABS.map((tab) => (
                <Chip
                  key={tab.id}
                  label={tab.label}
                  active={mineTab === tab.id}
                  theme={theme}
                  onPress={() => onMineTabChange(tab.id)}
                />
              ))}
            </Row>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={textStyle(theme, 11, true)}>{t("类型")}</Text>
            <Row gap={6}>
              {TYPE_FILTERS.map((filter) => (
                <Chip
                  key={filter.id}
                  label={filter.label}
                  active={typeFilter === filter.id}
                  theme={theme}
                  onPress={() => onTypeFilterChange(filter.id)}
                />
              ))}
            </Row>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={textStyle(theme, 11, true)}>{t("状态")}</Text>
            <Row gap={6}>
              {STATUS_FILTERS.map((filter) => (
                <Chip
                  key={filter.id}
                  label={filter.label}
                  active={statusFilter === filter.id}
                  theme={theme}
                  onPress={() => onStatusFilterChange(filter.id)}
                />
              ))}
              <Chip
                label="显示已取消"
                active={showCanceled}
                theme={theme}
                onPress={() => onShowCanceledChange(!showCanceled)}
              />
            </Row>
          </View>
        </View>
      ) : null}
    </View>
  );
}
