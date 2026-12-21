import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "./Text";
import {
  ackChangeRpc,
  ackChangesRpc,
  refreshChangesRpc,
  type WorkitemChange,
} from "../shared/contracts";
import { changesKey } from "./query";
import { useChanges } from "./changes";
import { useAwScope } from "./scope";
import {
  Badge,
  Button,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Row,
  SectionHeader,
  textStyle,
} from "./components";
import { errorMessage, formatDateTime } from "./lib";
import { useI18n } from "./i18n";

type NotificationFilter = "unread" | "all";

function changeTone(
  change: WorkitemChange["changes"][number],
): "success" | "warning" | "accent" | "muted" {
  if (change === "new") return "success";
  if (change === "status") return "warning";
  if (change === "assignee") return "accent";
  return "muted";
}

function changeLabel(change: WorkitemChange["changes"][number]): string {
  if (change === "new") return "新增";
  if (change === "status") return "状态";
  if (change === "assignee") return "指派";
  return "更新";
}

function changeDetail(item: WorkitemChange): string {
  if (item.changes.includes("status") && item.oldStatusName) {
    return `${item.oldStatusName} → ${item.newStatusName ?? "—"}`;
  }
  if (item.changes.includes("assignee") && item.oldAssignee) {
    return `${item.oldAssignee} → ${item.newAssignee ?? "—"}`;
  }
  if (item.changes.includes("updated")) return "标题或内容有更新";
  return "";
}

export function NotificationCenter({
  theme,
  compact,
  onOpenWorkitem,
}: {
  theme: PluginTheme;
  compact: boolean;
  onOpenWorkitem: (workspaceId: number, workitemId: number) => void;
}) {
  const { t } = useI18n();
  const { scope } = useAwScope();
  const changes = useChanges(scope);
  const ackAll = useRpc(ackChangesRpc);
  const ackOne = useRpc(ackChangeRpc);
  const refreshChanges = useRpc(refreshChangesRpc);
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<NotificationFilter>("unread");
  const [ackBusy, setAckBusy] = useState<string | null>(null);
  const [ackError, setAckError] = useState<string | null>(null);
  const [failedAck, setFailedAck] = useState<
    | { type: "all" }
    | { type: "one"; key: string }
    | null
  >(null);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const data = changes.data;
  const history = [...(data?.history ?? [])].sort(
    (left, right) => right.revision - left.revision,
  );
  const unreadItems = history.filter((item) => !item.read);
  const visibleItems = filter === "unread" ? unreadItems : history;
  const unreadCount = data?.totalCount ?? 0;

  async function markAllRead() {
    if (ackBusy !== null) return;
    setAckBusy("all");
    setAckError(null);
    try {
      const state = await ackAll({});
      queryClient.setQueryData(changesKey(scope), state);
      setFailedAck(null);
    } catch (error) {
      setAckError(errorMessage(error));
      setFailedAck({ type: "all" });
    } finally {
      setAckBusy(null);
    }
  }

  async function markOneRead(key: string) {
    if (ackBusy !== null) return;
    setAckBusy(key);
    setAckError(null);
    try {
      const state = await ackOne({ key });
      queryClient.setQueryData(changesKey(scope), state);
      setFailedAck(null);
    } catch (error) {
      setAckError(errorMessage(error));
      setFailedAck({ type: "one", key });
    } finally {
      setAckBusy(null);
    }
  }

  async function retryPoll() {
    if (refreshBusy) return;
    setRefreshBusy(true);
    try {
      const state = await refreshChanges({});
      queryClient.setQueryData(changesKey(scope), state);
    } catch {
      // The next poll keeps the error visible.
    } finally {
      setRefreshBusy(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <SectionHeader
        title="通知中心"
        subtitle={t("{{count}} 条未读 · 最近 {{history}} 条我参与的变化", {
          count: unreadCount,
          history: history.length,
        })}
        theme={theme}
        trailing={
          <Button
            label={ackBusy === "all" ? "处理中…" : "全部标记已读"}
            theme={theme}
            compact={compact}
            icon="CheckCheck"
            disabled={unreadCount === 0 || ackBusy !== null}
            onPress={() => void markAllRead()}
          />
        }
      />

      <Row gap={6}>
        <Chip
          label={t("未读 {{count}}", { count: unreadCount })}
          active={filter === "unread"}
          theme={theme}
          onPress={() => setFilter("unread")}
        />
        <Chip
          label={t("全部 {{count}}", { count: history.length })}
          active={filter === "all"}
          theme={theme}
          onPress={() => setFilter("all")}
        />
      </Row>

      {ackError ? (
        <View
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
            {ackError}
          </Text>
          {failedAck ? (
            <Button
              label="重试"
              theme={theme}
              compact
              disabled={ackBusy !== null}
              onPress={() => {
                if (failedAck.type === "all") void markAllRead();
                else void markOneRead(failedAck.key);
              }}
            />
          ) : null}
        </View>
      ) : null}

      {changes.isLoading ? <Loading theme={theme} label={t("读取通知…")} /> : null}
      {changes.error ? (
        <ErrorBox
          error={changes.error}
          theme={theme}
          onRetry={() => void changes.refetch()}
        />
      ) : null}
      {data?.error ? (
        <View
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
          <Text translate={false} style={{ flex: 1, color: theme.colors.statusDanger, fontSize: 11 }}>
            {data.error}
          </Text>
          <Button
            label={refreshBusy ? "刷新中…" : "重试"}
            theme={theme}
            compact
            disabled={refreshBusy}
            onPress={() => void retryPoll()}
          />
        </View>
      ) : null}

      {!changes.isLoading && !changes.error && visibleItems.length === 0 ? (
        filter === "unread" && history.length > 0 ? (
          <Empty
            title="没有未读通知"
            hint="已读通知仍会保留在全部通知中。"
            theme={theme}
            action={
              <Button label="查看全部" theme={theme} compact onPress={() => setFilter("all")} />
            }
          />
        ) : (
          <Empty
            title="暂无通知"
            hint="我参与的工单新增、状态、指派或内容发生变化后，会出现在这里。"
            theme={theme}
          />
        )
      ) : null}

      <View style={{ gap: 8 }}>
        {visibleItems.map((item) => (
          <View
            key={item.key}
            style={{
              borderWidth: 1,
              borderColor: theme.colors.border,
              borderRadius: 9,
              backgroundColor: theme.colors.surface1,
              padding: 11,
              gap: 7,
            }}
          >
            <Row gap={6}>
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: item.read
                    ? theme.colors.foregroundMuted
                    : theme.colors.accent,
                }}
              />
              {item.changes.map((change) => (
                <Badge
                  key={change}
                  label={changeLabel(change)}
                  tone={changeTone(change)}
                  theme={theme}
                />
              ))}
              <Text style={{ ...textStyle(theme, 10, true), marginLeft: "auto" }}>
                {formatDateTime(item.updatedAt)}
              </Text>
            </Row>
            <Text
              numberOfLines={compact ? 2 : 3}
              translate={false}
              style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}
            >
              {item.title || t("工单 #{{id}}", { id: item.id })}
            </Text>
            <Text translate={false} style={textStyle(theme, 11, true)}>
              {item.workspaceName || t("工作区 #{{id}}", { id: item.workspaceId })} · #{item.id}
              {item.workType ? ` · ${item.workType}` : ""}
              {item.statusName ? ` · ${item.statusName}` : ""}
            </Text>
            {changeDetail(item) ? (
              <Text style={textStyle(theme, 11, true)}>{changeDetail(item)}</Text>
            ) : null}
            <Row gap={7}>
              <Button
                label="打开工单"
                theme={theme}
                compact={compact}
                icon="ArrowRight"
                onPress={() => onOpenWorkitem(item.workspaceId, item.id)}
              />
              {!item.read ? (
                <Button
                  label={ackBusy === item.key ? "处理中…" : "标记已读"}
                  theme={theme}
                  compact={compact}
                  icon="Check"
                  disabled={ackBusy !== null}
                  onPress={() => void markOneRead(item.key)}
                />
              ) : (
                <Text style={textStyle(theme, 10, true)}>{t("已读")}</Text>
              )}
            </Row>
          </View>
        ))}
      </View>
    </View>
  );
}
