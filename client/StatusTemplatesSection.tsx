import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "./Text";
import { useI18n } from "./i18n";
import { WideModal } from "./WideModal";
import { callToolRpc } from "../shared/contracts";
import { awKey } from "./query";
import { useAwScope } from "./scope";
import {
  Badge,
  Button,
  Card,
  Chip,
  Empty,
  ErrorBox,
  JsonBlock,
  Loading,
  Row,
  SearchInput,
  SectionHeader,
  textStyle,
} from "./components";
import {
  asArray,
  asNumber,
  asRecord,
  asString,
  formatDateTime,
  listItems,
  workTypeLabel,
} from "./lib";

const WORK_TYPES = [
  { value: "REQ", label: "需求 REQ" },
  { value: "TASK", label: "任务 TASK" },
  { value: "BUG", label: "缺陷 BUG" },
] as const;

function nodeCategoryTone(category: string): "success" | "warning" | "danger" | "accent" | "muted" {
  if (category === "DONE") return "success";
  if (category === "CANCELED") return "danger";
  if (category === "IN_PROGRESS") return "accent";
  return "muted";
}

export function StatusTemplatesSection({
  workspaceId,
  theme,
  compact,
}: {
  workspaceId: number;
  theme: PluginTheme;
  compact: boolean;
}) {
  const { t } = useI18n();
  const call = useRpc(callToolRpc);
  const { scope } = useAwScope();
  const [workType, setWorkType] = useState<(typeof WORK_TYPES)[number]["value"]>("REQ");
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [keyword, setKeyword] = useState("");

  const query = useQuery({
    queryKey: awKey(scope, workspaceId, "status-templates", workType),
    queryFn: async () => {
      const response = await call({
        name: "autowonder.list_status_templates",
        arguments: { workspaceId, workType },
      });
      if (response.isError) throw new Error(response.contentText ?? "状态模版加载失败");
      return response.data;
    },
    retry: 1,
  });
  const items = listItems(query.data);
  const filteredItems = useMemo(() => {
    const needle = keyword.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) =>
      [
        asString(item.id),
        asString(item.name),
        asString(item.workType),
        workTypeLabel(asString(item.workType)),
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [items, keyword]);

  return (
    <View style={{ gap: 14 }}>
      <SectionHeader
        title="状态模版"
        subtitle="查看工单状态节点与推荐流转。当前 MCP 只提供只读查询，编辑请到 AutoWonder 页面。"
        theme={theme}
      />
      <Row gap={6}>
        {WORK_TYPES.map((type) => (
          <Chip
            key={type.value}
            label={type.label}
            active={workType === type.value}
            theme={theme}
            onPress={() => setWorkType(type.value)}
          />
        ))}
      </Row>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <View style={{ flexGrow: 1, minWidth: compact ? 170 : 220, maxWidth: 360 }}>
          <SearchInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索状态模版名称或 ID…"
            theme={theme}
          />
        </View>
        {keyword.trim() !== "" ? (
          <Button
            label="清空筛选"
            theme={theme}
            compact={compact}
            icon="X"
            onPress={() => setKeyword("")}
          />
        ) : null}
      </View>

      {query.isLoading ? <Loading theme={theme} /> : null}
      {query.error ? (
        <ErrorBox error={query.error} theme={theme} onRetry={() => void query.refetch()} />
      ) : null}
      {!query.isLoading && !query.error && items.length === 0 ? (
        <Empty title="暂无状态模版" theme={theme} />
      ) : null}
      {!query.isLoading && !query.error && items.length > 0 && filteredItems.length === 0 ? (
        <Empty
          title="没有匹配的状态模版"
          hint="换个关键词试试。"
          theme={theme}
          action={
            <Button label="清空筛选" theme={theme} compact onPress={() => setKeyword("")} />
          }
        />
      ) : null}

      <View style={{ gap: 8 }}>
        {filteredItems.map((item) => (
          <Pressable
            key={String(item.id)}
            accessibilityRole="button"
            accessibilityLabel={asString(item.name)}
            onPress={() => setSelected(item)}
            style={({ pressed }) => ({
              backgroundColor: theme.colors.surface1,
              borderWidth: 1,
              borderColor: theme.colors.border,
              borderRadius: 9,
              padding: 12,
              gap: 6,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <Row gap={7}>
              <Text
                translate={false}
                style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "500", flex: 1 }}
              >
                {asString(item.name)}
              </Text>
              {item.isDefault === true ? <Badge label="默认" theme={theme} tone="accent" /> : null}
            </Row>
            <Text translate={false} style={textStyle(theme, 11, true)}>
              {t("{{id}} · {{type}} · 更新于 {{time}}", {
                id: `#${String(item.id ?? "")}`,
                type: t(workTypeLabel(asString(item.workType))),
                time: formatDateTime(item.gmtModified),
              })}
            </Text>
          </Pressable>
        ))}
      </View>

      <StatusTemplateDetail
        open={selected !== null}
        item={selected}
        workspaceId={workspaceId}
        theme={theme}
        compact={compact}
        onClose={() => setSelected(null)}
      />
    </View>
  );
}

function StatusTemplateDetail({
  open,
  item,
  workspaceId,
  theme,
  compact,
  onClose,
}: {
  open: boolean;
  item: Record<string, unknown> | null;
  workspaceId: number;
  theme: PluginTheme;
  compact: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const call = useRpc(callToolRpc);
  const { scope } = useAwScope();
  const query = useQuery({
    queryKey: awKey(scope, workspaceId, "status-template-detail", item?.id),
    queryFn: async () => {
      const response = await call({
        name: "autowonder.get_status_template",
        arguments: { workspaceId, id: item?.id },
      });
      if (response.isError) throw new Error(response.contentText ?? "状态模版详情加载失败");
      return response.data;
    },
    enabled: open && item !== null,
    retry: 1,
  });
  const data = asRecord(query.data ?? item);
  const nodes = asArray(data.nodes).map(asRecord);
  const transitions = asArray(data.transitions).map(asRecord);
  const nodeName = (id: unknown) => {
    const found = nodes.find((node) => asNumber(node.id) === asNumber(id));
    return asString(found?.name) || `#${asString(id)}`;
  };

  return (
    <WideModal
      title={asString(data.name) || t("状态模版")}
      open={open}
      onClose={onClose}
      theme={theme}
      maxWidth={860}
    >
      <View style={{ gap: 14 }}>
          {query.isLoading ? <Loading theme={theme} /> : null}
          {query.error ? (
            <ErrorBox error={query.error} theme={theme} onRetry={() => void query.refetch()} />
          ) : null}
          <Row gap={7}>
            <Badge label={asString(data.workType) || "—"} theme={theme} />
            {data.isDefault === true ? <Badge label="默认模版" theme={theme} tone="accent" /> : null}
          </Row>

          {!query.isLoading && !query.error ? (
            <>
              <View style={{ gap: 7 }}>
                <Text style={textStyle(theme, 12, true)}>
                  {t("状态节点（{{count}}）", { count: nodes.length })}
                </Text>
                {nodes.length === 0 ? (
                  <Text style={textStyle(theme, 11, true)}>{t("暂无状态节点")}</Text>
                ) : null}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
                  {nodes.map((node) => (
                    <Card
                      key={String(node.id)}
                      theme={theme}
                      style={{ width: compact ? "100%" : "48%" }}
                    >
                      <Row gap={7}>
                        <Text
                          translate={false}
                          style={{
                            color: theme.colors.foreground,
                            fontSize: 13,
                            fontWeight: "500",
                            flex: 1,
                          }}
                        >
                          {asString(node.name)}
                        </Text>
                        <Badge
                          label={asString(node.category)}
                          theme={theme}
                          tone={nodeCategoryTone(asString(node.category))}
                        />
                      </Row>
                      <Text translate={false} style={textStyle(theme, 11, true)}>
                        {asString(node.code)} · #{String(node.id ?? "")}
                      </Text>
                    </Card>
                  ))}
                </View>
              </View>

              <View style={{ gap: 7 }}>
                <Text style={textStyle(theme, 12, true)}>
                  {t("推荐流转（{{count}}）", { count: transitions.length })}
                </Text>
                {transitions.length === 0 ? (
                  <Text style={textStyle(theme, 11, true)}>暂无推荐流转。</Text>
                ) : (
                  transitions.map((transition) => (
                    <Text
                      key={String(transition.id)}
                      translate={false}
                      style={textStyle(theme, 12)}
                    >
                      {nodeName(transition.fromNodeId)} → {nodeName(transition.toNodeId)} ·{" "}
                      {asString(transition.name)}
                    </Text>
                  ))
                )}
              </View>
            </>
          ) : null}

          <JsonBlock value={data} theme={theme} maxHeight={320} title="原始 JSON" />
          <Button label="关闭" theme={theme} onPress={onClose} />
      </View>
    </WideModal>
  );
}
