import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { callToolRpc, type ToolDescriptor } from "../../shared/contracts";
import {
  Badge,
  Button,
  Divider,
  ErrorBox,
  JsonBlock,
  KeyValueRows,
  Loading,
  MarkdownBlock,
  Row,
  textStyle,
} from "../components";
import { Text } from "../Text";
import { WideModal } from "../WideModal";
import { WorkitemDetail } from "../workitems/WorkitemDetail";
import { useI18n } from "../i18n";
import {
  FIELD_LABELS,
  asRecord,
  asString,
  formatDateTime,
  formatValue,
  listItems,
  statusCategoryLabel,
  truncate,
} from "../lib";
import { awKey } from "../query";
import { useAwScope, useWorkspaceInvalidate } from "../scope";
import { safeToolResult } from "../tooling/schema";
import { DetailActions } from "./DetailActions";
import type { ExtraSectionDef, ResourceDef } from "./types";

export function EntityDetailModal({
  open,
  item,
  resource,
  workspaceId,
  theme,
  compact,
  tools,
  decorateItem,
  onClose,
  onAction,
}: {
  open: boolean;
  item: Record<string, unknown> | null;
  resource: ResourceDef;
  workspaceId: number;
  theme: PluginTheme;
  compact: boolean;
  tools: ToolDescriptor[];
  decorateItem?: (item: Record<string, unknown>) => Record<string, unknown>;
  onClose: () => void;
  onAction: (toolName: string, data: Record<string, unknown>) => void;
}) {
  const { t } = useI18n();
  const call = useRpc(callToolRpc);
  const { scope } = useAwScope();
  const invalidateWorkspace = useWorkspaceInvalidate(workspaceId);
  const [rawOpen, setRawOpen] = useState(false);

  const detailQuery = useQuery({
    queryKey: awKey(scope, workspaceId, "resource", resource.id, "detail", item?.id),
    queryFn: async () => {
      if (!resource.detailTool || !item) return item;
      const response = await call({
        name: resource.detailTool,
        arguments: { workspaceId, id: item.id },
      });
      if (response.isError) throw new Error(response.contentText ?? t("详情加载失败"));
      return response.data;
    },
    enabled: open && item !== null,
    retry: 1,
  });

  const rawData = detailQuery.data
    ? { ...asRecord(item), ...asRecord(detailQuery.data) }
    : asRecord(item);
  const data = decorateItem ? decorateItem(rawData) : rawData;
  const title =
    asString(data[resource.titleField]) ||
    (data.id === undefined ? resource.label : `${resource.label} #${formatValue(data.id)}`);
  const content = resource.contentField ? asString(data[resource.contentField]) : "";
  const isWorkitem = resource.id === "workitems";
  const safeRaw = safeToolResult(resource.detailTool ?? resource.listTool, data);

  useEffect(() => {
    setRawOpen(false);
  }, [item?.id, resource.id]);

  function handleChanged() {
    void invalidateWorkspace();
  }

  return (
    <WideModal
      title={truncate(title, compact ? 48 : 90)}
      subtitle={t(resource.label)}
      open={open}
      onClose={onClose}
      theme={theme}
      maxWidth={960}
    >
      <View style={{ gap: 12 }}>
        <View style={{ gap: 6 }}>
          <Row gap={6}>
            {resource.badgeField && asString(data[resource.badgeField]) ? (
              <Badge label={asString(data[resource.badgeField])} theme={theme} />
            ) : null}
            {data.statusCategory &&
            statusCategoryLabel(asString(data.statusCategory)) !==
              (resource.badgeField ? asString(data[resource.badgeField]) : "") ? (
              <Badge label={statusCategoryLabel(asString(data.statusCategory))} theme={theme} />
            ) : null}
            {data.id !== undefined ? (
              <Badge label={`#${formatValue(data.id)}`} theme={theme} tone="muted" />
            ) : null}
          </Row>
        </View>

        {detailQuery.isLoading ? <Loading theme={theme} label={t("加载详情…")} /> : null}
        {detailQuery.error ? (
          <ErrorBox
            error={detailQuery.error}
            theme={theme}
            onRetry={() => void detailQuery.refetch()}
          />
        ) : null}

        {isWorkitem ? (
          <WorkitemDetail
            key={String(item?.id ?? "workitem")}
            data={data}
            workspaceId={workspaceId}
            theme={theme}
            compact={compact}
            tools={tools}
            resource={resource}
            onAction={onAction}
            onChanged={handleChanged}
          />
        ) : (
          <>
            <DetailActions
              data={data}
              resource={resource}
              workspaceId={workspaceId}
              theme={theme}
              compact={compact}
              tools={tools}
              onAction={onAction}
              onChanged={handleChanged}
            />

            {resource.summaryFields && resource.summaryFields.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Text style={textStyle(theme, 12, true)}>{t("摘要")}</Text>
                <KeyValueRows
                  columns={compact ? 1 : 2}
                  theme={theme}
                  entries={resource.summaryFields.map((field) => ({
                    label: FIELD_LABELS[field] ?? field,
                    value: data[field],
                  }))}
                />
              </View>
            ) : null}

            {content ? (
              <View style={{ gap: 6 }}>
                <Text style={textStyle(theme, 12, true)}>{t("正文")}</Text>
                <MarkdownBlock
                  text={content}
                  theme={theme}
                  maxHeight={compact ? 280 : 420}
                />
              </View>
            ) : null}

            {resource.DetailExtra ? (
              <resource.DetailExtra
                data={data}
                workspaceId={workspaceId}
                theme={theme}
                compact={compact}
                onChanged={handleChanged}
              />
            ) : null}

            {resource.extraSections?.map((section) => (
              <ExtraSection
                key={section.title}
                section={section}
                data={data}
                workspaceId={workspaceId}
                theme={theme}
                compact={compact}
              />
            ))}
          </>
        )}

        <Divider theme={theme} />
        <Row gap={8}>
          <Button
            label={rawOpen ? "收起原始数据" : "查看原始 JSON"}
            theme={theme}
            compact={compact}
            icon="Code"
            onPress={() => setRawOpen((value) => !value)}
          />
          <Button
            label={detailQuery.isFetching ? "刷新中…" : "刷新详情"}
            theme={theme}
            compact={compact}
            icon="RefreshCw"
            disabled={detailQuery.isFetching}
            onPress={() => void detailQuery.refetch()}
          />
        </Row>
        {rawOpen ? (
          <>
            {safeRaw.redacted ? (
              <Text style={{ color: theme.colors.statusWarning, fontSize: 11 }}>
                {t("敏感字段已打码；如需 token，请在 AutoWonder 对应页面查看。")}
              </Text>
            ) : null}
            <JsonBlock value={safeRaw.data} theme={theme} maxHeight={360} />
          </>
        ) : null}
      </View>
    </WideModal>
  );
}
function ExtraSection({
  section,
  data,
  workspaceId,
  theme,
  compact,
}: {
  section: ExtraSectionDef;
  data: Record<string, unknown>;
  workspaceId: number;
  theme: PluginTheme;
  compact: boolean;
}) {
  const { t } = useI18n();
  const call = useRpc(callToolRpc);
  const { scope } = useAwScope();
  const [showAll, setShowAll] = useState(false);
  const args = section.args
    ? section.args(data, workspaceId)
    : { workspaceId, id: data.id };
  const query = useQuery({
    queryKey: awKey(
      scope,
      workspaceId,
      "resource-extra",
      section.tool,
      data.id,
      JSON.stringify(args),
    ),
    queryFn: async () => {
      const response = await call({ name: section.tool, arguments: args });
      if (response.isError) {
        throw new Error(
          response.contentText ??
            t("{{resource}}加载失败", { resource: t(section.title) }),
        );
      }
      return response.data;
    },
    enabled: data.id !== undefined,
    retry: 1,
  });
  const items = listItems(query.data, section.itemsKey ?? "items");
  const visibleItems = showAll ? items.slice(0, 30) : items.slice(0, 5);

  return (
    <View style={{ gap: 7 }}>
      <Row gap={8}>
        <Text style={textStyle(theme, 12, true)}>
          {t(section.title)} {items.length > 0 ? `(${items.length})` : ""}
        </Text>
        <Button
          label={query.isFetching ? "刷新中…" : "刷新"}
          theme={theme}
          compact
          disabled={query.isFetching}
          onPress={() => void query.refetch()}
        />
      </Row>
      {query.isLoading ? <Loading theme={theme} label={t("加载中…")} /> : null}
      {query.error ? (
        <ErrorBox error={query.error} theme={theme} onRetry={() => void query.refetch()} />
      ) : null}
      {!query.isLoading && !query.error && items.length === 0 ? (
        <Text style={textStyle(theme, 12, true)}>
          {section.emptyText ?? t("暂无记录")}
        </Text>
      ) : null}
      <View style={{ gap: 7 }}>
        {visibleItems.map((entry, index) => {
          const itemTitle = section.itemTitle?.(entry);
          const longFields = section.fields.filter((field) => field.multiline);
          const shortFields = section.fields.filter((field) => !field.multiline);
          return (
            <View
              key={`${asString(entry.id) || index}`}
              style={{
                borderWidth: 1,
                borderColor: theme.colors.border,
                borderRadius: 8,
                backgroundColor: theme.colors.surface1,
                padding: 10,
                gap: 7,
              }}
            >
              {itemTitle ? (
                <Text
                  translate={false}
                  style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "500" }}
                >
                  {itemTitle}
                </Text>
              ) : null}
              {shortFields.length > 0 ? (
                <KeyValueRows
                  columns={compact ? 1 : 2}
                  theme={theme}
                  entries={shortFields.map((field) => ({
                    label: field.label,
                    value:
                      field.format === "date"
                        ? formatDateTime(entry[field.key])
                        : entry[field.key],
                  }))}
                />
              ) : null}
              {longFields.map((field) => (
                <View key={field.key} style={{ gap: 4 }}>
                  <Text style={textStyle(theme, 11, true)}>{t(field.label)}</Text>
                  <MarkdownBlock
                    text={asString(entry[field.key]) || "—"}
                    theme={theme}
                    maxHeight={220}
                  />
                </View>
              ))}
            </View>
          );
        })}
      </View>
      {items.length > 5 ? (
        <Button
          label={showAll ? "收起" : t("显示更多（已显示 {{shown}}/{{visible}}）", {
            shown: visibleItems.length,
            visible: items.length,
          })}
          theme={theme}
          compact
          icon={showAll ? "ChevronUp" : "ChevronDown"}
          onPress={() => setShowAll((value) => !value)}
        />
      ) : null}
    </View>
  );
}
