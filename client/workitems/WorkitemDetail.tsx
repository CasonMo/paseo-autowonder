import type { PluginTheme } from "@getpaseo/plugin";
import { View } from "react-native";
import type { ToolDescriptor } from "../../shared/contracts";
import { Badge, Divider, KeyValueRows, MarkdownBlock, Row, textStyle } from "../components";
import { Text } from "../Text";
import { WorkitemDocuments } from "../WorkitemDocuments";
import { useI18n } from "../i18n";
import {
  FIELD_LABELS,
  asArray,
  asNumber,
  asString,
  displayStatus,
  formatDateTime,
  formatValue,
} from "../lib";
import type { ResourceDef } from "../resource/types";
import { DetailActions } from "../resource/DetailActions";
import { WorkitemDelivery } from "./WorkitemDelivery";
import { WorkitemDiscussion } from "./WorkitemDiscussion";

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
  const workitemId = asNumber(data.id);
  const content = resource.contentField ? asString(data[resource.contentField]) : "";
  const hasContent = content.trim().length > 0;
  const summaryEntries = (resource.summaryFields ?? []).map((field) => ({
    label: FIELD_LABELS[field] ?? field,
    value: data[field],
  }));
  const hasSummary = summaryEntries.some(
    ({ value }) => value !== null && value !== undefined && value !== "",
  );
  const sectionKey =
    workitemId === undefined ? "missing" : `${workspaceId}:${workitemId}`;

  function unavailableSection(title: string) {
    return (
      <View style={{ gap: 8 }}>
        <Text style={textStyle(theme, 12, true)}>{title}</Text>
        <Text style={textStyle(theme, 11, true)}>
          {t("缺少工单 ID，相关内容不可用。")}
        </Text>
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      {workitemId !== undefined ? (
        <DetailActions
          key={`actions-${sectionKey}`}
          data={data}
          resource={resource}
          workspaceId={workspaceId}
          theme={theme}
          compact={compact}
          tools={tools}
          onAction={onAction}
          onChanged={onChanged}
        />
      ) : (
        unavailableSection(t("操作"))
      )}

      <Divider theme={theme} />
      <HealthSection data={data} theme={theme} compact={compact} />

      <Divider theme={theme} />
      <View style={{ gap: 8 }}>
        <Text style={textStyle(theme, 12, true)}>{t("摘要")}</Text>
        {hasSummary ? (
          <KeyValueRows
            columns={compact ? 1 : 2}
            theme={theme}
            entries={summaryEntries}
          />
        ) : (
          <Text style={textStyle(theme, 11, true)}>{t("暂无摘要。")}</Text>
        )}
      </View>

      <Divider theme={theme} />
      <View style={{ gap: 8 }}>
        <Text style={textStyle(theme, 12, true)}>{t("正文")}</Text>
        {hasContent ? (
          <MarkdownBlock text={content} theme={theme} />
        ) : (
          <Text style={textStyle(theme, 11, true)}>{t("暂无正文。")}</Text>
        )}
      </View>

      <Divider theme={theme} />
      {workitemId !== undefined ? (
        <WorkitemDiscussion
          key={`discussion-${sectionKey}`}
          data={data}
          workspaceId={workspaceId}
          theme={theme}
          compact={compact}
          onChanged={onChanged}
        />
      ) : (
        unavailableSection(t("讨论"))
      )}

      <Divider theme={theme} />
      {workitemId !== undefined ? (
        <WorkitemDelivery
          key={`delivery-${sectionKey}`}
          data={data}
          workspaceId={workspaceId}
          theme={theme}
          compact={compact}
          onChanged={onChanged}
        />
      ) : (
        unavailableSection(t("交付"))
      )}

      <Divider theme={theme} />
      {workitemId !== undefined ? (
        <View style={{ gap: 8 }}>
          <Text style={textStyle(theme, 12, true)}>{t("文档")}</Text>
          <WorkitemDocuments
            key={`documents-${sectionKey}`}
            workspaceId={workspaceId}
            workitemId={workitemId}
            theme={theme}
            compact={compact}
            onChanged={onChanged}
          />
        </View>
      ) : (
        unavailableSection(t("文档"))
      )}
    </View>
  );
}
