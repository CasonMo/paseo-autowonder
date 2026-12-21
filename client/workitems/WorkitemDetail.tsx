import type { PluginTheme } from "@getpaseo/plugin";
import { useEffect, useState } from "react";
import { View } from "react-native";
import type { ToolDescriptor } from "../../shared/contracts";
import { Badge, Chip, Divider, KeyValueRows, MarkdownBlock, Row, textStyle } from "../components";
import { Text } from "../Text";
import { WorkitemDocuments } from "../WorkitemDocuments";
import { useI18n } from "../i18n";
import { FIELD_LABELS, asArray, asNumber, asString, displayStatus, formatDateTime, formatValue } from "../lib";
import type { ResourceDef } from "../resource/types";
import { DetailActions } from "../resource/DetailActions";
import { WorkitemDelivery } from "./WorkitemDelivery";
import { WorkitemDiscussion } from "./WorkitemDiscussion";

type WorkitemTab = "overview" | "discussion" | "delivery" | "documents";

const TABS: { id: WorkitemTab; label: string }[] = [
  { id: "overview", label: "概览与动作" },
  { id: "discussion", label: "讨论" },
  { id: "delivery", label: "交付" },
  { id: "documents", label: "文档" },
];

function HealthSection({
  data,
  theme,
  compact,
}: {
  data: Record<string, unknown>;
  theme: PluginTheme;
  compact: boolean;
}) {
  const { t } = useI18n();
  return (
    <View style={{ gap: 9 }}>
      <Row gap={6}>
        <Text style={textStyle(theme, 12, true)}>{t("健康与交付")}</Text>
        <Badge
          label={displayStatus(asString(data.health)) || "—"}
          theme={theme}
          tone={asString(data.health) === "OK" ? "success" : "warning"}
        />
        {data.watched === true ? (
          <Badge label={t("已关注")} theme={theme} tone="accent" />
        ) : null}
        {data.pendingDecision === true ? (
          <Badge label={t("待决策")} theme={theme} tone="warning" />
        ) : null}
      </Row>
      <KeyValueRows
        columns={compact ? 1 : 2}
        theme={theme}
        entries={[
          { label: "健康原因", value: asString(data.healthReason) || undefined },
          { label: "停滞分钟", value: data.healthStalledMinutes },
          { label: "流转警告", value: asString(data.transitionWarning) || undefined },
          { label: "警告码", value: asString(data.transitionWarningCode) || undefined },
          { label: "计划阶段", value: asString(data.scheduledPhase) || undefined },
          {
            label: "计划开始",
            value: asString(data.scheduledStartAt)
              ? formatDateTime(data.scheduledStartAt)
              : undefined,
          },
          {
            label: "实际触发",
            value: asString(data.scheduledStartTriggeredAt)
              ? formatDateTime(data.scheduledStartTriggeredAt)
              : undefined,
          },
          {
            label: "标签",
            value: asArray(data.tags).map(asString).filter(Boolean).join(", ") || undefined,
          },
          { label: "来源", value: asString(data.sourceUrl) || undefined },
          {
            label: "最近评论",
            value: asString(data.myLastCommentAt)
              ? formatDateTime(data.myLastCommentAt)
              : undefined,
          },
          {
            label: "外部协作",
            value:
              data.externalCollaboration === undefined
                ? undefined
                : formatValue(data.externalCollaboration),
          },
        ]}
      />
    </View>
  );
}

export function WorkitemDetail({
  data,
  workspaceId,
  theme,
  compact,
  tools,
  resource,
  onAction,
  onChanged,
}: {
  data: Record<string, unknown>;
  workspaceId: number;
  theme: PluginTheme;
  compact: boolean;
  tools: ToolDescriptor[];
  resource: ResourceDef;
  onAction: (toolName: string, preset: Record<string, unknown>) => void;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<WorkitemTab>("overview");
  const [visited, setVisited] = useState<Set<WorkitemTab>>(() => new Set(["overview"]));
  const workitemId = asNumber(data.id);

  useEffect(() => {
    setTab("overview");
  }, [workitemId, workspaceId]);

  const content = resource.contentField ? asString(data[resource.contentField]) : "";

  function selectTab(next: WorkitemTab) {
    setTab(next);
    setVisited((current) => {
      if (current.has(next)) return current;
      const updated = new Set(current);
      updated.add(next);
      return updated;
    });
  }

  return (
    <View style={{ gap: 12 }}>
      <Row gap={6}>
        {TABS.map((entry) => (
          <Chip
            key={entry.id}
            label={entry.label}
            active={tab === entry.id}
            theme={theme}
            onPress={() => selectTab(entry.id)}
          />
        ))}
      </Row>

      <View style={{ display: tab === "overview" ? "flex" : "none", gap: 12 }}>
          <DetailActions
            data={data}
            resource={resource}
            workspaceId={workspaceId}
            theme={theme}
            compact={compact}
            tools={tools}
            onAction={onAction}
            onChanged={onChanged}
          />
          <Divider theme={theme} />
          <HealthSection data={data} theme={theme} compact={compact} />
          {resource.summaryFields && resource.summaryFields.length > 0 ? (
            <>
              <Divider theme={theme} />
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
            </>
          ) : null}
          {content ? (
            <>
              <Divider theme={theme} />
              <View style={{ gap: 6 }}>
                <Text style={textStyle(theme, 12, true)}>{t("正文")}</Text>
                <MarkdownBlock text={content} theme={theme} maxHeight={compact ? 300 : 420} />
              </View>
            </>
          ) : null}
      </View>

      {visited.has("discussion") ? (
        <View style={{ display: tab === "discussion" ? "flex" : "none" }}>
          <WorkitemDiscussion
            data={data}
            workspaceId={workspaceId}
            theme={theme}
            compact={compact}
            onChanged={onChanged}
          />
        </View>
      ) : null}

      {visited.has("delivery") ? (
        <View style={{ display: tab === "delivery" ? "flex" : "none" }}>
          <WorkitemDelivery
            data={data}
            workspaceId={workspaceId}
            theme={theme}
            compact={compact}
            onChanged={onChanged}
          />
        </View>
      ) : null}

      {visited.has("documents") && workitemId !== undefined ? (
        <View style={{ display: tab === "documents" ? "flex" : "none" }}>
          <WorkitemDocuments
            workspaceId={workspaceId}
            workitemId={workitemId}
            theme={theme}
            compact={compact}
            onChanged={onChanged}
          />
        </View>
      ) : null}
    </View>
  );
}
