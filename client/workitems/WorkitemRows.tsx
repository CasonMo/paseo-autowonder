import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { memo } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text } from "../Text";
import { Badge, Button, Loading, Row, textStyle } from "../components";
import { useI18n } from "../i18n";
import {
  asNumber,
  asString,
  displayStatus,
  errorMessage,
  formatDateTime,
  priorityLabel,
  workTypeLabel,
} from "../lib";
import { workitemAssigneeText } from "./model";

interface StatusBadgePalette {
  text: string;
  background: string;
}

const STATUS_BADGE_COLORS: Record<"light" | "dark", Record<string, StatusBadgePalette>> = {
  dark: {
    NEW: { text: "#cbd5e1", background: "rgba(100, 116, 139, 0.22)" },
    IN_PROGRESS: { text: "#c4b5fd", background: "rgba(139, 92, 246, 0.24)" },
    PENDING_DECISION: { text: "#f0abfc", background: "rgba(217, 70, 239, 0.24)" },
    DONE: { text: "#5eead4", background: "rgba(20, 184, 166, 0.22)" },
    CANCELED: { text: "#d4d4d8", background: "rgba(113, 113, 122, 0.22)" },
  },
  light: {
    NEW: { text: "#475569", background: "rgba(100, 116, 139, 0.12)" },
    IN_PROGRESS: { text: "#6d28d9", background: "rgba(139, 92, 246, 0.12)" },
    PENDING_DECISION: { text: "#a21caf", background: "rgba(217, 70, 239, 0.12)" },
    DONE: { text: "#0f766e", background: "rgba(20, 184, 166, 0.12)" },
    CANCELED: { text: "#52525b", background: "rgba(113, 113, 122, 0.12)" },
  },
};

function surfaceLuminance(value: string): number | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (hex) {
    const digits =
      hex[1].length === 3
        ? hex[1]
            .split("")
            .map((char) => char + char)
            .join("")
        : hex[1];
    const r = parseInt(digits.slice(0, 2), 16);
    const g = parseInt(digits.slice(2, 4), 16);
    const b = parseInt(digits.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000;
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(value.trim());
  if (rgb) {
    return (Number(rgb[1]) * 299 + Number(rgb[2]) * 587 + Number(rgb[3]) * 114) / 1000;
  }
  return null;
}

function isDarkSurface(theme: PluginTheme): boolean {
  const luminance = surfaceLuminance(theme.colors.surface0);
  return luminance === null || luminance < 128;
}

function statusBadgeColors(category: string, theme: PluginTheme): StatusBadgePalette {
  const palette = STATUS_BADGE_COLORS[isDarkSurface(theme) ? "dark" : "light"];
  return (
    palette[category] ?? {
      text: theme.colors.foregroundMuted,
      background: theme.colors.surface2,
    }
  );
}

function StatusBadge({
  label,
  category,
  theme,
}: {
  label: string;
  category: string;
  theme: PluginTheme;
}) {
  const colors = statusBadgeColors(category, theme);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: colors.background,
        alignSelf: "flex-start",
      }}
    >
      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.text }} />
      <Text style={{ color: theme.colors.foreground, fontSize: 11 }}>{label}</Text>
    </View>
  );
}

export function workitemColumnColor(category: string, theme: PluginTheme): string {
  if (category === "IN_PROGRESS") return theme.colors.accent;
  if (category === "PENDING_DECISION") return theme.colors.statusWarning;
  if (category === "DONE") return theme.colors.statusSuccess;
  if (category === "CANCELED") return theme.colors.statusDanger;
  return theme.colors.foregroundMuted;
}

function priorityTone(value: unknown): "danger" | "warning" | "accent" | "muted" {
  const priority = asNumber(value);
  if (priority === 1) return "danger";
  if (priority === 2) return "warning";
  if (priority === 3) return "accent";
  return "muted";
}

function priorityColor(value: unknown, theme: PluginTheme): string {
  const tone = priorityTone(value);
  if (tone === "danger") return theme.colors.statusDanger;
  if (tone === "warning") return theme.colors.statusWarning;
  if (tone === "accent") return theme.colors.accent;
  return theme.colors.foregroundMuted;
}

function executionTone(
  status: string,
): "success" | "warning" | "danger" | "accent" | "muted" {
  if (["QUEUED", "PENDING", "WAITING"].includes(status)) return "warning";
  if (["RUNNING", "PACKAGING", "DISPATCHED", "ACKED"].includes(status)) return "accent";
  if (["FAILED", "ERROR"].includes(status)) return "danger";
  return "muted";
}

function showExecutionStatus(status: string): boolean {
  return status !== "" && status !== "SUCCEEDED" && status !== "CANCELED";
}

function Avatar({
  initial,
  theme,
}: {
  initial: string;
  theme: PluginTheme;
}) {
  return (
    <View
      style={{
        width: 18,
        height: 18,
        borderRadius: 9,
        backgroundColor: theme.colors.surface2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: theme.colors.foreground, fontSize: 10 }}>{initial}</Text>
    </View>
  );
}

export const WorkitemCard = memo(function WorkitemCard({
  item,
  theme,
  compact,
  onOpenDetail,
}: {
  item: Record<string, unknown>;
  theme: PluginTheme;
  compact: boolean;
  onOpenDetail: (item: Record<string, unknown>) => void;
}) {
  const { t } = useI18n();
  const id = asNumber(item.id);
  const type = asString(item.workType);
  const priority = priorityLabel(item.priority);
  const statusName = asString(item.statusName);
  const executionStatus = asString(item.executionStatus);
  const creator = asString(item.creatorName) || asString(item.creatorDisplayName) || "—";
  const assignee = workitemAssigneeText(item, t("未指派"));
  const assigneeInitial = assignee.replace(/[（(].*$/, "").trim().slice(0, 1) || "?";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={asString(item.title)}
      onPress={() => onOpenDetail(item)}
      style={({ pressed }) => ({
        backgroundColor: theme.colors.surface0,
        borderWidth: 1,
        borderColor: pressed ? theme.colors.accent : theme.colors.border,
        borderRadius: 8,
        padding: compact ? 10 : 11,
        gap: 7,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Text
        numberOfLines={3}
        translate={false}
        style={{
          color: theme.colors.foreground,
          fontSize: 13,
          fontWeight: "600",
          lineHeight: 19,
        }}
      >
        {asString(item.title)}
      </Text>
      <Row gap={6}>
        <Text translate={false} style={textStyle(theme, 11, true)}>
          #{String(id ?? "")}
        </Text>
        <Text translate={false} style={textStyle(theme, 11, true)}>
          {t(workTypeLabel(type) || type || "任务")}
        </Text>
        {priority ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <View
              style={{
                width: 5,
                height: 5,
                borderRadius: 3,
                backgroundColor: priorityColor(item.priority, theme),
              }}
            />
            <Text style={textStyle(theme, 11, true)}>{t(priority)}</Text>
          </View>
        ) : null}
        {statusName ? (
          <StatusBadge label={statusName} category={asString(item.statusCategory)} theme={theme} />
        ) : null}
        {showExecutionStatus(executionStatus) ? (
          <Badge
            label={displayStatus(executionStatus)}
            theme={theme}
            tone={executionTone(executionStatus)}
          />
        ) : null}
      </Row>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Avatar initial={assigneeInitial} theme={theme} />
        <Text
          numberOfLines={1}
          translate={false}
          style={{
            color: theme.colors.foreground,
            fontSize: 11,
            fontWeight: "600",
            flexShrink: 1,
          }}
        >
          {assignee}
        </Text>
        {creator !== "—" ? (
          <Text
            numberOfLines={1}
            translate={false}
            style={{ ...textStyle(theme, 10, true), flex: 1, textAlign: "right" }}
          >
            {t("创建者")} {creator}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
});

export const WorkitemListRow = memo(function WorkitemListRow({
  item,
  theme,
  onOpenDetail,
}: {
  item: Record<string, unknown>;
  theme: PluginTheme;
  onOpenDetail: (item: Record<string, unknown>) => void;
}) {
  const { t } = useI18n();
  const id = asNumber(item.id);
  const type = asString(item.workType);
  const statusName = asString(item.statusName);
  const executionStatus = asString(item.executionStatus);
  const assignee = workitemAssigneeText(item, t("未指派"));
  const priority = priorityLabel(item.priority);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={asString(item.title)}
      onPress={() => onOpenDetail(item)}
      style={({ pressed }) => ({
        minHeight: 52,
        paddingHorizontal: 12,
        paddingVertical: 10,
        gap: 6,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: pressed ? theme.colors.accent : theme.colors.border,
        backgroundColor: theme.colors.surface1,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
          <Text
            numberOfLines={2}
            translate={false}
            style={{
              color: theme.colors.foreground,
              fontSize: 13,
              fontWeight: "600",
              lineHeight: 19,
            }}
          >
            {asString(item.title)}
          </Text>
          <Row gap={6}>
            <Text translate={false} style={textStyle(theme, 11, true)}>
              #{String(id ?? "")} · {t(workTypeLabel(type) || type || "任务")}
              {priority ? ` · ${t(priority)}` : ""}
            </Text>
            {statusName ? (
              <StatusBadge
                label={statusName}
                category={asString(item.statusCategory)}
                theme={theme}
              />
            ) : null}
            {showExecutionStatus(executionStatus) ? (
              <Badge
                label={displayStatus(executionStatus)}
                theme={theme}
                tone={executionTone(executionStatus)}
              />
            ) : null}
          </Row>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text
              numberOfLines={1}
              translate={false}
              style={{
                color: theme.colors.foreground,
                fontSize: 11,
                fontWeight: "500",
                flexShrink: 1,
              }}
            >
              {assignee}
            </Text>
            {asString(item.gmtModified) ? (
              <Text style={{ ...textStyle(theme, 10, true), marginLeft: "auto" }}>
                {formatDateTime(item.gmtModified)}
              </Text>
            ) : null}
          </View>
        </View>
        <Icon name="ChevronRight" size={16} color={theme.colors.foregroundMuted} />
      </View>
    </Pressable>
  );
});

export const StatusColumn = memo(function StatusColumn({
  category,
  label,
  items,
  theme,
  compact,
  width,
  height,
  loading,
  error,
  fetching,
  onRetry,
  onOpenDetail,
}: {
  category: string;
  label: string;
  items: Record<string, unknown>[];
  theme: PluginTheme;
  compact: boolean;
  width: number;
  height: number;
  loading: boolean;
  error: unknown;
  fetching: boolean;
  onRetry: () => void;
  onOpenDetail: (item: Record<string, unknown>) => void;
}) {
  const { t } = useI18n();
  const accent = workitemColumnColor(category, theme);
  const tone =
    category === "DONE"
      ? "success"
      : category === "PENDING_DECISION"
        ? "warning"
        : category === "IN_PROGRESS"
          ? "accent"
          : category === "CANCELED"
            ? "danger"
            : "muted";
  return (
    <View
      style={{
        width,
        height,
        overflow: "hidden",
        borderRadius: 10,
        backgroundColor: theme.colors.surface1,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderTopWidth: 2,
        borderTopColor: accent,
        padding: 10,
        gap: 9,
      }}
    >
      <Row gap={7}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: accent }} />
        <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
          {t(label)}
        </Text>
        <Badge label={String(items.length)} theme={theme} tone={tone} />
      </Row>
      {error ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: theme.colors.statusDanger, fontSize: 11, lineHeight: 16 }}>
            {errorMessage(error)}
          </Text>
          <Button
            label={fetching ? "加载中…" : "重试"}
            theme={theme}
            compact
            disabled={fetching}
            onPress={onRetry}
          />
        </View>
      ) : null}
      {loading && items.length === 0 ? (
        <Loading theme={theme} label={t("读取工单…")} />
      ) : null}
      {!loading && !error && items.length === 0 ? (
        <View
          style={{
            flex: 1,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: theme.colors.border,
            borderRadius: 8,
            alignItems: "center",
            justifyContent: "center",
            minHeight: 72,
          }}
        >
          <Text style={textStyle(theme, 11, true)}>{t("暂无工单")}</Text>
        </View>
      ) : null}
      {items.length > 0 ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
          nestedScrollEnabled
          showsVerticalScrollIndicator
        >
          {items.map((item) => (
            <WorkitemCard
              key={String(item.id)}
              item={item}
              theme={theme}
              compact={compact}
              onOpenDetail={onOpenDetail}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
});
