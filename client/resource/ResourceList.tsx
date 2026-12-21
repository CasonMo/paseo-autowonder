import { useRpc } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { callToolRpc, type ToolDescriptor } from "../../shared/contracts";
import {
  Badge,
  Button,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Row,
  SearchInput,
  SectionHeader,
  textStyle,
} from "../components";
import { Text } from "../Text";
import { ToolRunner } from "../ToolRunner";
import { useI18n } from "../i18n";
import {
  asString,
  formatDateTime,
  formatValue,
  listItems,
  workTypeLabel,
} from "../lib";
import { awKey, useDebouncedValue } from "../query";
import { useAwScope } from "../scope";
import { EntityDetailModal } from "./EntityDetail";
import {
  allowedListKeys,
  buildResourceListArgs,
  clearResourceFilters,
  hasActiveResourceFilters,
  hasNextResourcePage,
  removeResourceFilter,
  supportsResourcePagination,
  totalFromListResponse,
} from "./model";
import type { ColumnDef, ResourceDef } from "./types";

function renderColumnValue(
  item: Record<string, unknown>,
  column: ColumnDef,
  theme: PluginTheme,
) {
  const raw = column.value ? column.value(item) : item[column.key];
  if (raw === null || raw === undefined || raw === "") {
    return <Text style={textStyle(theme, 12, true)}>—</Text>;
  }
  if (column.kind === "badge") {
    const label = column.key === "workType" ? workTypeLabel(asString(raw)) : asString(raw);
    return <Badge label={label} theme={theme} />;
  }
  if (column.kind === "date") {
    return <Text style={textStyle(theme, 12, true)}>{formatDateTime(raw)}</Text>;
  }
  if (column.kind === "id") {
    return (
      <Text style={{ ...textStyle(theme, 12, true), fontFamily: "monospace" }}>
        #{asString(raw)}
      </Text>
    );
  }
  return (
    <Text numberOfLines={1} translate={false} style={textStyle(theme, 12)}>
      {formatValue(raw)}
    </Text>
  );
}

export function ResourceSection({
  resource,
  workspaceId,
  theme,
  compact,
  tools,
  decorateItem,
  onOpenDetail,
}: {
  resource: ResourceDef;
  workspaceId: number;
  theme: PluginTheme;
  compact: boolean;
  tools: ToolDescriptor[];
  decorateItem?: (item: Record<string, unknown>) => Record<string, unknown>;
  onOpenDetail?: (
    item: Record<string, unknown>,
    resource: ResourceDef,
    decorateItem?: (item: Record<string, unknown>) => Record<string, unknown>,
  ) => void;
}) {
  const { t } = useI18n();
  const call = useRpc(callToolRpc);
  const { scope } = useAwScope();
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [runner, setRunner] = useState<{
    tool: ToolDescriptor;
    preset: Record<string, unknown>;
  } | null>(null);
  const pageSize = resource.pageSize ?? 20;
  const debouncedKeyword = useDebouncedValue(keyword, 300);
  const toolMap = useMemo(() => new Map(tools.map((tool) => [tool.name, tool])), [tools]);
  const listReady = toolMap.has(resource.listTool);
  const listSchemaKeys = useMemo(
    () => allowedListKeys(toolMap.get(resource.listTool)?.inputSchema),
    [toolMap, resource.listTool],
  );
  const supportsPagination = supportsResourcePagination(listSchemaKeys);
  const filtersActive = hasActiveResourceFilters(keyword, filters);

  const query = useQuery({
    queryKey: awKey(
      scope,
      workspaceId,
      "resource",
      resource.id,
      "list",
      page,
      debouncedKeyword,
      filters,
    ),
    queryFn: async () => {
      const args = buildResourceListArgs({
        resource,
        workspaceId,
        page,
        pageSize,
        keyword: debouncedKeyword,
        filters,
        allowedKeys: listSchemaKeys,
      });
      const response = await call({ name: resource.listTool, arguments: args });
      if (response.isError) {
        throw new Error(
          response.contentText ??
            t("{{resource}}加载失败", { resource: t(resource.label) }),
        );
      }
      return response.data;
    },
    enabled: listReady,
    retry: 1,
  });

  const items = listItems(query.data, resource.itemsKey ?? "items").map((item) =>
    decorateItem ? decorateItem(item) : item,
  );
  const total = totalFromListResponse(query.data);
  const hasNextPage = hasNextResourcePage({
    page,
    pageSize,
    itemCount: items.length,
    total,
  });

  function resetFilters() {
    const cleared = clearResourceFilters();
    setKeyword(cleared.keyword);
    setFilters(cleared.filters);
    setPage(1);
  }

  function openCreate() {
    if (!resource.createTool) return;
    const tool = toolMap.get(resource.createTool);
    if (!tool) return;
    setRunner({ tool, preset: { workspaceId, ...resource.createPreset } });
  }

  function openAction(toolName: string, data: Record<string, unknown>) {
    const tool = toolMap.get(toolName);
    if (!tool) return;
    setRunner({ tool, preset: { workspaceId, ...data } });
  }

  const hasSearchOrFilters =
    Boolean(resource.searchKey) || Boolean(resource.filters && resource.filters.length > 0);

  return (
    <View style={{ gap: 12 }}>
      <SectionHeader
        title={t(resource.label)}
        subtitle={t("{{count}} 条{{more}}", {
          count: items.length,
          more:
            total !== undefined
              ? items.length < total
                ? t("（可能还有更多）")
                : ""
              : items.length >= pageSize
                ? t("（可能还有更多）")
                : "",
        })}
        theme={theme}
        trailing={
          resource.createTool ? (
            <Button
              label="新建"
              theme={theme}
              tone="primary"
              compact={compact}
              icon="Plus"
              disabled={!toolMap.has(resource.createTool)}
              onPress={openCreate}
            />
          ) : undefined
        }
      />

      {hasSearchOrFilters ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            {resource.searchKey ? (
              <View style={{ flexGrow: 1, minWidth: compact ? 170 : 220, maxWidth: 380 }}>
                <SearchInput
                  value={keyword}
                  onChangeText={(value) => {
                    setKeyword(value);
                    setPage(1);
                  }}
                  placeholder={resource.searchPlaceholder ?? "搜索…"}
                  theme={theme}
                />
              </View>
            ) : null}
            {filtersActive ? (
              <Button
                label="清空筛选"
                theme={theme}
                compact={compact}
                icon="X"
                onPress={resetFilters}
              />
            ) : null}
          </View>
          {resource.filters?.map((filter) => (
            <View key={filter.key} style={{ gap: 5 }}>
              <Text style={textStyle(theme, 10, true)}>{t(filter.label)}</Text>
              <Row gap={6}>
                <Chip
                  label="全部"
                  active={!filters[filter.key]}
                  theme={theme}
                  onPress={() => {
                    setFilters((current) => removeResourceFilter(current, filter.key));
                    setPage(1);
                  }}
                />
                {filter.options.map((option) => (
                  <Chip
                    key={option.value}
                    label={option.label}
                    active={filters[filter.key] === option.value}
                    theme={theme}
                    onPress={() => {
                      setFilters((current) => ({
                        ...current,
                        [filter.key]: option.value,
                      }));
                      setPage(1);
                    }}
                  />
                ))}
              </Row>
            </View>
          ))}
        </View>
      ) : null}

      {!listReady ? (
        <ErrorBox
          error={new Error(t("工具 {{tool}} 不可用", { tool: resource.listTool }))}
          theme={theme}
        />
      ) : query.isLoading ? (
        <Loading theme={theme} />
      ) : query.error ? (
        <ErrorBox error={query.error} theme={theme} onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <Empty
          title={filtersActive ? "没有匹配结果" : "暂无数据"}
          hint={
            filtersActive
              ? "清空筛选或换个关键词试试。"
              : "切换工作区或调整筛选条件后再试。"
          }
          theme={theme}
          action={
            filtersActive ? (
              <Button label="清空筛选" theme={theme} compact onPress={resetFilters} />
            ) : undefined
          }
        />
      ) : (
        <View style={{ gap: 8 }}>
          {items.map((item, index) => {
            const title = asString(item[resource.titleField]) || `#${formatValue(item.id)}`;
            const subtitle = (resource.subtitleFields ?? [])
              .map((field) => {
                const value = item[field];
                return value === null || value === undefined || value === ""
                  ? ""
                  : formatValue(value);
              })
              .filter(Boolean)
              .join(" · ");
            const badgeValue = resource.badgeField ? asString(item[resource.badgeField]) : "";
            return (
              <Pressable
                key={`${asString(item.id) || index}`}
                accessibilityRole="button"
                accessibilityLabel={title}
                onPress={() => {
                  if (onOpenDetail) onOpenDetail(item, resource, decorateItem);
                  else setSelected(item);
                }}
                style={({ pressed }) => ({
                  backgroundColor: theme.colors.surface1,
                  borderWidth: 1,
                  borderColor: pressed ? theme.colors.accent : theme.colors.border,
                  borderRadius: 9,
                  padding: 11,
                  gap: 7,
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text
                      numberOfLines={compact ? 2 : 1}
                      translate={false}
                      style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "500" }}
                    >
                      {title}
                    </Text>
                    {subtitle ? (
                      <Text numberOfLines={1} translate={false} style={textStyle(theme, 11, true)}>
                        {subtitle}
                      </Text>
                    ) : null}
                  </View>
                  {badgeValue ? <Badge label={badgeValue} theme={theme} /> : null}
                  <Icon name="ChevronRight" size={16} color={theme.colors.foregroundMuted} />
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {resource.columns
                    .filter((column) => !(compact && column.hideCompact))
                    .slice(0, compact ? 3 : 6)
                    .map((column) => (
                      <View
                        key={column.key}
                        style={{
                          minWidth: compact ? undefined : column.width ?? 90,
                          flexGrow: compact ? 0 : 1,
                          flexBasis: compact ? undefined : column.width ?? 90,
                          maxWidth: compact ? "100%" : undefined,
                        }}
                      >
                        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
                          {t(column.label)}
                        </Text>
                        {renderColumnValue(item, column, theme)}
                      </View>
                    ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {listReady &&
      supportsPagination &&
      !query.isLoading &&
      !query.error &&
      (page > 1 || hasNextPage) ? (
        <Row gap={8}>
          <Button
            label="上一页"
            theme={theme}
            compact={compact}
            disabled={page <= 1}
            onPress={() => setPage((value) => Math.max(1, value - 1))}
          />
          <Text style={textStyle(theme, 12, true)}>{t("第 {{page}} 页", { page })}</Text>
          <Button
            label="下一页"
            theme={theme}
            compact={compact}
            disabled={!hasNextPage}
            onPress={() => setPage((value) => value + 1)}
          />
        </Row>
      ) : null}

      <EntityDetailModal
        open={selected !== null}
        item={selected}
        resource={resource}
        workspaceId={workspaceId}
        theme={theme}
        compact={compact}
        tools={tools}
        decorateItem={decorateItem}
        onClose={() => setSelected(null)}
        onAction={openAction}
      />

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
