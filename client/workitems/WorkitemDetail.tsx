import type { PluginTheme } from "@getpaseo/plugin";
import { View, type TextStyle } from "react-native";
import type { ToolDescriptor } from "../../shared/contracts";
import { Badge, Card, MarkdownBlock, Row, textStyle } from "../components";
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
  priorityLabel,
} from "../lib";
import type { ResourceDef } from "../resource/types";
import { DetailActions } from "../resource/DetailActions";
import { workitemAssigneeText } from "./model";
import { WorkitemDelivery } from "./WorkitemDelivery";
import { WorkitemDiscussion } from "./WorkitemDiscussion";

const SUMMARY_EXCLUDED_FIELDS = new Set(["health", "statusName", "statusCategory"]);
const SUMMARY_DATE_FIELDS = new Set(["gmtCreate", "gmtModified"]);

interface SummaryEntry {
  label: string;
  display: string;
  forceLong?: boolean;
}

function sectionTitleStyle(theme: PluginTheme): TextStyle {
  return {
    color: theme.colors.foreground,
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20,
  };
}

function hasMeaningfulValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function tagsText(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    const tags = value.map(asString).filter(Boolean);
    return tags.length > 0 ? tags.join(", ") : undefined;
  }
  const text = asString(value).trim();
  return text || undefined;
}

function formattedDate(value: unknown): string | undefined {
  return hasMeaningfulValue(value) ? formatDateTime(value) : undefined;
}

function rawText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return formatValue(value);
}

function enumText(value: unknown, t: (text: string) => string): string {
  const text = asString(value);
  return text ? t(displayStatus(text)) : "";
}

function localizedValue(value: unknown, t: (text: string) => string): string {
  if (typeof value === "string") return value;
  return t(formatValue(value));
}

function isLongSummaryEntry(entry: SummaryEntry, threshold: number): boolean {
  return (
    entry.forceLong === true ||
    entry.display.length > threshold ||
    entry.display.includes("\n")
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
  const health = asString(data.health);
  const sectionKey =
    workitemId === undefined ? "missing" : `${workspaceId}:${workitemId}`;
  const summaryColumns = compact ? 2 : 3;
  const longValueThreshold = compact ? 36 : 64;
  const summaryEntries: SummaryEntry[] = [];
  const seenSummaryLabels = new Set<string>();

  function addSummaryEntry(
    label: string,
    display: string | undefined,
    forceLong = false,
  ) {
    if (!display || !display.trim() || seenSummaryLabels.has(label)) return;
    seenSummaryLabels.add(label);
    summaryEntries.push({ label, display, forceLong });
  }

  for (const field of resource.summaryFields ?? []) {
    if (SUMMARY_EXCLUDED_FIELDS.has(field)) continue;
    const label = FIELD_LABELS[field] ?? field;
    const raw = data[field];
    if (field === "assigneeLabel") {
      const hasAssignee =
        hasMeaningfulValue(data.assigneeLabel) ||
        hasMeaningfulValue(data.assigneeDisplayName) ||
        hasMeaningfulValue(data.assigneeName);
      addSummaryEntry(
        label,
        hasAssignee ? workitemAssigneeText(data, t("未指派")) : undefined,
      );
      continue;
    }
    if (!hasMeaningfulValue(raw)) continue;
    if (field === "workType" || field === "executionStatus") {
      addSummaryEntry(label, enumText(raw, t));
    } else if (field === "priority") {
      addSummaryEntry(label, t(priorityLabel(raw)));
    } else if (SUMMARY_DATE_FIELDS.has(field)) {
      addSummaryEntry(label, formatDateTime(raw));
    } else {
      addSummaryEntry(label, rawText(raw));
    }
  }
  addSummaryEntry("健康原因", asString(data.healthReason) || undefined);
  addSummaryEntry(
    "停滞分钟",
    hasMeaningfulValue(data.healthStalledMinutes)
      ? rawText(data.healthStalledMinutes)
      : undefined,
  );
  addSummaryEntry("流转警告", asString(data.transitionWarning) || undefined);
  addSummaryEntry("警告码", asString(data.transitionWarningCode) || undefined);
  addSummaryEntry("计划阶段", enumText(data.scheduledPhase, t) || undefined);
  addSummaryEntry("计划开始", formattedDate(data.scheduledStartAt));
  addSummaryEntry("实际触发", formattedDate(data.scheduledStartTriggeredAt));
  addSummaryEntry("标签", tagsText(data.tags));
  addSummaryEntry("来源", asString(data.sourceUrl) || undefined, true);
  addSummaryEntry("最近评论", formattedDate(data.myLastCommentAt));
  addSummaryEntry(
    "外部协作",
    data.externalCollaboration === null || data.externalCollaboration === undefined
      ? undefined
      : localizedValue(data.externalCollaboration, t),
  );

  const orderedSummaryEntries = [
    ...summaryEntries.filter(
      (entry) => !isLongSummaryEntry(entry, longValueThreshold),
    ),
    ...summaryEntries.filter((entry) =>
      isLongSummaryEntry(entry, longValueThreshold),
    ),
  ];

  function renderSummaryEntry(entry: SummaryEntry) {
    const isLong = isLongSummaryEntry(entry, longValueThreshold);
    return (
      <View
        key={entry.label}
        style={{
          width: isLong ? "100%" : `${100 / summaryColumns - 1.5}%`,
          minWidth: isLong ? undefined : compact ? 110 : 150,
          gap: 2,
        }}
      >
        <Text
          translate={false}
          style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}
        >
          {t(entry.label)}
        </Text>
        <Text
          selectable
          translate={false}
          style={{ color: theme.colors.foreground, fontSize: 13, lineHeight: 18 }}
        >
          {entry.display}
        </Text>
      </View>
    );
  }

  function unavailableSection() {
    return (
      <Text style={textStyle(theme, 12, true)}>
        {t("缺少工单 ID，相关内容不可用。")}
      </Text>
    );
  }

  const hasActions =
    (resource.actions?.length ?? 0) > 0 || resource.ActionsExtra !== undefined;

  return (
    <View style={{ gap: 14 }}>
      {workitemId === undefined || hasActions ? (
        <Card theme={theme} style={{ padding: compact ? 12 : 14 }}>
          <Text style={sectionTitleStyle(theme)}>{t("操作")}</Text>
          {workitemId !== undefined ? (
            <DetailActions
              hideTitle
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
            unavailableSection()
          )}
        </Card>
      ) : null}

      <Card theme={theme} style={{ padding: compact ? 12 : 14, gap: 8 }}>
        <Row gap={6} wrap>
          <Text style={sectionTitleStyle(theme)}>{t("摘要")}</Text>
          {health ? (
            <Badge
              label={displayStatus(health)}
              theme={theme}
              tone={health.toUpperCase() === "OK" ? "success" : "warning"}
            />
          ) : null}
          {data.watched === true ? (
            <Badge label={t("已关注")} theme={theme} tone="accent" />
          ) : null}
          {data.pendingDecision === true ? (
            <Badge label={t("待决策")} theme={theme} tone="warning" />
          ) : null}
        </Row>
        {orderedSummaryEntries.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {orderedSummaryEntries.map(renderSummaryEntry)}
          </View>
        ) : (
          <Text style={textStyle(theme, 12, true)}>{t("暂无摘要。")}</Text>
        )}
      </Card>

      <Card theme={theme} style={{ padding: compact ? 12 : 14, gap: 12 }}>
        <View style={{ gap: 8 }}>
          <Text style={sectionTitleStyle(theme)}>{t("正文")}</Text>
          {hasContent ? (
            <MarkdownBlock text={content} theme={theme} />
          ) : (
            <Text style={textStyle(theme, 12, true)}>{t("暂无正文。")}</Text>
          )}
        </View>
        {workitemId !== undefined ? (
          <WorkitemDocuments
            key={`documents-${sectionKey}`}
            workspaceId={workspaceId}
            workitemId={workitemId}
            theme={theme}
            compact={compact}
            onChanged={onChanged}
          />
        ) : (
          <View style={{ gap: 8 }}>
            <Text style={sectionTitleStyle(theme)}>{t("文档")}</Text>
            {unavailableSection()}
          </View>
        )}
      </Card>

      <Card theme={theme} style={{ padding: compact ? 12 : 14 }}>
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
          <View style={{ gap: 8 }}>
            <Text style={sectionTitleStyle(theme)}>{t("讨论")}</Text>
            {unavailableSection()}
          </View>
        )}
      </Card>

      <Card theme={theme} style={{ padding: compact ? 12 : 14 }}>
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
          <View style={{ gap: 8 }}>
            <Text style={sectionTitleStyle(theme)}>{t("交付")}</Text>
            {unavailableSection()}
          </View>
        )}
      </Card>
    </View>
  );
}
