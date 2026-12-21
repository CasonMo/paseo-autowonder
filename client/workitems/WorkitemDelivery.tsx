import { useRpc } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text } from "../Text";
import { useI18n } from "../i18n";
import { callToolRpc } from "../../shared/contracts";
import { Badge, Button, Divider, Loading, Row, textStyle } from "../components";
import { canPauseDispatch } from "../executions/model";
import { awKey, optionsKey } from "../query";
import { useAwScope } from "../scope";
import { isDeliveryStateReady } from "./model";
import {
  asArray,
  asNumber,
  asRecord,
  asString,
  displayStatus,
  errorMessage,
  formatDateTime,
  formatValue,
  listItems,
} from "../lib";

const RESTART_COLUMNS = [
  { label: "轮次", width: 48 },
  { label: "状态", width: 100 },
  { label: "数字员工", width: 170 },
  { label: "操作人", width: 104 },
  { label: "创建时间", width: 124 },
  { label: "更新时间", width: 124 },
] as const;

export function WorkitemDelivery({
  data,
  workspaceId,
  theme,
  compact,
  onChanged,
}: {
  data: Record<string, unknown>;
  workspaceId: number;
  theme: PluginTheme;
  compact: boolean;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const call = useRpc(callToolRpc);
  const toast = useToast();
  const { scope } = useAwScope();
  const workitemId = asNumber(data.id);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [expandedExecution, setExpandedExecution] = useState<number | null>(null);
  const [recordsOpen, setRecordsOpen] = useState(false);

  useEffect(() => {
    setConfirmKey(null);
    setExpandedExecution(null);
    setRecordsOpen(false);
  }, [workspaceId, workitemId]);

  const recoveryQuery = useQuery({
    queryKey: awKey(scope, workspaceId, "workitem-delivery", workitemId),
    queryFn: async () => {
      const response = await call({
        name: "autowonder.get_delivery_recovery",
        arguments: { workspaceId, workitemId },
      });
      if (response.isError) throw new Error(response.contentText ?? t("交付恢复加载失败"));
      return response.data;
    },
    enabled: workitemId !== undefined,
    retry: 1,
  });
  const agentsQuery = useQuery({
    queryKey: optionsKey(scope, workspaceId, "agents"),
    queryFn: async () => {
      const response = await call({
        name: "autowonder.list_agents",
        arguments: { workspaceId, size: 100 },
      });
      if (response.isError) throw new Error(response.contentText ?? t("数字员工加载失败"));
      return response.data;
    },
    enabled: workitemId !== undefined,
    retry: 1,
  });

  const recovery = asRecord(recoveryQuery.data);
  const executions = asArray(recovery.executions).map(asRecord);
  const restarts = asArray(recovery.restarts).map(asRecord);
  const deliveryStateReady = isDeliveryStateReady({
    isSuccess: recoveryQuery.isSuccess,
    isFetching: recoveryQuery.isFetching,
    isError: recoveryQuery.isError,
    closed: recovery.closed,
  });
  const agents = listItems(agentsQuery.data, "items");
  const agentNames = useMemo(() => {
    const map = new Map<number, string>();
    for (const agent of agents) {
      const id = asNumber(agent.id);
      if (id !== undefined) map.set(id, asString(agent.name));
    }
    return map;
  }, [agents]);
  const dispatchAgents = useMemo(() => {
    const map = new Map<number, { id: number; name: string }>();
    for (const execution of executions) {
      const dispatchId = asNumber(execution.dispatchId);
      const agentId = asNumber(execution.agentId);
      if (dispatchId === undefined || agentId === undefined) continue;
      map.set(dispatchId, {
        id: agentId,
        name: asString(execution.agentName) || agentNames.get(agentId) || "",
      });
    }
    return map;
  }, [executions, agentNames]);
  const executionSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const execution of executions) {
      const status = asString(execution.status) || "UNKNOWN";
      counts.set(status, (counts.get(status) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([status, count]) => `${t(displayStatus(status)) || status} ${count}`)
      .join(" · ");
  }, [executions, t]);
  const deliveryStateKnown =
    recoveryQuery.isSuccess &&
    !recoveryQuery.isError &&
    typeof recovery.closed === "boolean";
  const statusLabel = deliveryStateKnown
    ? recovery.closed === true
      ? t("已关闭")
      : t("未关闭")
    : recoveryQuery.error
      ? t("交付状态未就绪")
      : recoveryQuery.isLoading || recoveryQuery.isFetching
        ? t("加载中…")
        : t("交付状态未就绪");
  const statusTone: "muted" | "accent" | "warning" = deliveryStateKnown
    ? recovery.closed === true
      ? "muted"
      : "accent"
    : recoveryQuery.error
      ? "warning"
      : "muted";
  const executionCountText = deliveryStateKnown ? String(executions.length) : "—";
  const restartCountText = deliveryStateKnown ? String(restarts.length) : "—";
  const statusSummary = deliveryStateKnown
    ? executionSummary || t("暂无执行记录")
    : "";
  const deliverySummary = [
    `${t("执行记录")} ${executionCountText}`,
    `${t("重启记录")} ${restartCountText}`,
    ...(statusSummary ? [statusSummary] : []),
  ].join(" · ");

  useEffect(() => {
    setConfirmKey(null);
  }, [recovery.closed, recoveryQuery.isFetching]);

  async function pauseExecution(dispatchId: number) {
    if (workitemId === undefined || busy !== null || !deliveryStateReady) return;
    setBusy(`pause-${dispatchId}`);
    try {
      const response = await call({
        name: "autowonder.pause_dispatch",
        arguments: { workspaceId, workitemId, dispatchId },
      });
      if (response.isError) {
        toast.error(response.contentText ?? t("暂停失败"));
        return;
      }
      toast.show(t("已提交暂停"), { variant: "success" });
      void recoveryQuery.refetch();
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  async function deliveryAction(action: string, dispatchId?: number, key?: string) {
    if (workitemId === undefined || busy !== null || !deliveryStateReady) return;
    const confirm = key ?? `${action}-${dispatchId ?? "workitem"}`;
    const destructive = ["cancel", "close"].includes(action);
    if (destructive && confirmKey !== confirm) {
      setConfirmKey(confirm);
      toast.show(t("再点一次确认"), { variant: "warning" });
      return;
    }
    setBusy(confirm);
    try {
      const response = await call({
        name: "autowonder.control_delivery",
        arguments: {
          workspaceId,
          workitemId,
          action,
          ...(dispatchId !== undefined ? { dispatchId } : {}),
        },
      });
      if (response.isError) {
        toast.error(response.contentText ?? t("操作失败"));
        return;
      }
      toast.show(t("操作已提交"), { variant: "success" });
      setConfirmKey(null);
      void recoveryQuery.refetch();
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  function toggleRecords() {
    if (recordsOpen) {
      setExpandedExecution(null);
      setConfirmKey(null);
    }
    setRecordsOpen((value) => !value);
  }

  if (workitemId === undefined) return null;

  return (
    <View style={{ gap: 10 }}>
      <Row gap={8} wrap>
        <View style={{ flex: 1, minWidth: compact ? 150 : 200, gap: 4 }}>
          <Row gap={6} wrap>
            <Text
              style={{
                color: theme.colors.foreground,
                fontSize: 14,
                fontWeight: "600",
                lineHeight: 20,
              }}
            >
              {t("交付")}
            </Text>
            <Badge label={statusLabel} theme={theme} tone={statusTone} />
          </Row>
          <Text
            translate={false}
            style={{ ...textStyle(theme, 11, true), lineHeight: 16 }}
          >
            {deliverySummary}
          </Text>
        </View>
        <Row gap={6}>
          <Button
            label={recoveryQuery.isFetching ? "刷新中…" : "刷新"}
            theme={theme}
            compact={compact}
            icon="RefreshCw"
            disabled={recoveryQuery.isFetching}
            onPress={() => void recoveryQuery.refetch()}
          />
          <Button
            label={
              deliveryStateKnown
                ? recovery.closed === true
                  ? "重新打开"
                  : confirmKey === "close-workitem"
                    ? "再点确认"
                    : "关闭工单"
                : "交付状态未就绪"
            }
            theme={theme}
            compact={compact}
            tone={
              deliveryStateKnown && recovery.closed === false ? "danger" : "default"
            }
            disabled={!deliveryStateReady || busy !== null}
            onPress={() => {
              if (!deliveryStateReady) return;
              void deliveryAction(
                recovery.closed === true ? "reopen" : "close",
                undefined,
                recovery.closed === true ? "reopen-workitem" : "close-workitem",
              );
            }}
          />
        </Row>
      </Row>

      {recoveryQuery.isLoading ? (
        <Loading theme={theme} label={t("读取交付记录…")} />
      ) : null}
      {recoveryQuery.error ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: theme.colors.statusDanger, fontSize: 11 }}>
            {errorMessage(recoveryQuery.error)}
          </Text>
          <Button
            label="重试"
            theme={theme}
            compact
            onPress={() => void recoveryQuery.refetch()}
          />
        </View>
      ) : null}

      {recoveryQuery.isSuccess && !recoveryQuery.isError ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              recordsOpen ? t("收起执行与重启记录") : t("展开执行与重启记录")
            }
            accessibilityState={{ expanded: recordsOpen }}
            onPress={toggleRecords}
            style={({ pressed }) => ({
              minHeight: 36,
              alignSelf: "flex-start",
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 10,
              paddingVertical: 8,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface2,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Icon
              name={recordsOpen ? "ChevronUp" : "ChevronDown"}
              size={14}
              color={theme.colors.foreground}
            />
            <Text
              style={{
                color: theme.colors.foreground,
                fontSize: 12,
                fontWeight: "500",
              }}
            >
              {recordsOpen ? t("收起执行与重启记录") : t("展开执行与重启记录")}
            </Text>
          </Pressable>
          {recordsOpen ? (
            <>
              <View style={{ gap: 7 }}>
                <Text
                  style={{
                    color: theme.colors.foreground,
                    fontSize: 12,
                    fontWeight: "600",
                  }}
                >
                  {t("执行记录")} · {executions.length}
                </Text>
                {executions.length === 0 ? (
                  <Text style={textStyle(theme, 11, true)}>{t("暂无执行记录")}</Text>
                ) : (
                  <View style={{ gap: 7 }}>
                    {executions.map((execution, index) => {
                      const dispatchId = asNumber(execution.dispatchId);
                      const status = asString(execution.status);
                      const pausable = canPauseDispatch(status);
                      const rowKey = dispatchId ?? -index - 1;
                      const cancelKey = `cancel-${dispatchId ?? index}`;
                      const expanded = expandedExecution === rowKey;
                      return (
                        <View
                          key={String(rowKey)}
                          style={{
                            borderWidth: 1,
                            borderColor: theme.colors.border,
                            borderRadius: 7,
                            backgroundColor: theme.colors.surface0,
                            overflow: "hidden",
                          }}
                        >
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`${t("派发")} #${asString(dispatchId) || "—"}`}
                            accessibilityState={{ expanded }}
                            onPress={() =>
                              setExpandedExecution((current) =>
                                current === rowKey ? null : rowKey,
                              )
                            }
                            style={({ pressed }) => ({
                              minHeight: 40,
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 6,
                              padding: 8,
                              opacity: pressed ? 0.8 : 1,
                            })}
                          >
                            <View
                              style={{
                                flex: 1,
                                minWidth: 0,
                                flexDirection: "row",
                                alignItems: "center",
                                flexWrap: "wrap",
                                gap: 6,
                              }}
                            >
                              <Text
                                style={{
                                  color: theme.colors.foreground,
                                  fontSize: 12,
                                  fontWeight: "600",
                                }}
                              >
                                {t("派发")} #{asString(dispatchId) || "—"}
                              </Text>
                              {status ? (
                                <Badge label={displayStatus(status)} theme={theme} />
                              ) : null}
                              {asString(execution.phase) ? (
                                <Badge
                                  label={asString(execution.phase)}
                                  theme={theme}
                                  tone="muted"
                                />
                              ) : null}
                              {asNumber(execution.attempt) !== undefined ? (
                                <Text style={textStyle(theme, 10, true)}>
                                  {t("尝试")} {asNumber(execution.attempt)}
                                </Text>
                              ) : null}
                              {asString(execution.updatedAt) ? (
                                <Text style={textStyle(theme, 10, true)}>
                                  {formatDateTime(execution.updatedAt)}
                                </Text>
                              ) : null}
                            </View>
                            <Icon
                              name={expanded ? "ChevronUp" : "ChevronDown"}
                              size={13}
                              color={theme.colors.foregroundMuted}
                            />
                          </Pressable>
                          {expanded ? (
                            <View
                              style={{
                                paddingHorizontal: 8,
                                paddingBottom: 8,
                                gap: 4,
                                borderTopWidth: 1,
                                borderTopColor: theme.colors.border,
                              }}
                            >
                              <Text style={textStyle(theme, 10, true)}>
                                {t("数字员工")} #{asString(execution.agentId) || "—"}
                                {asString(execution.errorCode)
                                  ? ` · ${asString(execution.errorCode)}`
                                  : ""}
                              </Text>
                              {asString(execution.error) ? (
                                <Text
                                  selectable
                                  translate={false}
                                  style={{ color: theme.colors.statusDanger, fontSize: 10 }}
                                >
                                  {asString(execution.error)}
                                </Text>
                              ) : null}
                              {execution.recovery !== undefined ? (
                                <Text
                                  selectable
                                  translate={false}
                                  style={textStyle(theme, 10, true)}
                                >
                                  {formatValue(execution.recovery)}
                                </Text>
                              ) : null}
                              <Row gap={6}>
                                {pausable && dispatchId !== undefined ? (
                                  <Button
                                    label={busy === `pause-${dispatchId}` ? "暂停中…" : "暂停"}
                                    theme={theme}
                                    compact
                                    icon="Pause"
                                    disabled={busy !== null || !deliveryStateReady}
                                    onPress={() => void pauseExecution(dispatchId)}
                                  />
                                ) : null}
                                {execution.retryable === true && dispatchId !== undefined ? (
                                  <Button
                                    label={busy === `retry-${dispatchId}` ? "重试中…" : "重试"}
                                    theme={theme}
                                    compact
                                    icon="RefreshCw"
                                    disabled={busy !== null || !deliveryStateReady}
                                    onPress={() => void deliveryAction("retry", dispatchId)}
                                  />
                                ) : null}
                                {pausable && dispatchId !== undefined ? (
                                  <Button
                                    label={confirmKey === cancelKey ? "再点确认" : "取消"}
                                    theme={theme}
                                    compact
                                    tone="danger"
                                    icon="X"
                                    disabled={busy !== null || !deliveryStateReady}
                                    onPress={() => void deliveryAction("cancel", dispatchId)}
                                  />
                                ) : null}
                              </Row>
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>

              <Divider theme={theme} />

              <View style={{ gap: 7 }}>
                <Text
                  style={{
                    color: theme.colors.foreground,
                    fontSize: 12,
                    fontWeight: "600",
                  }}
                >
                  {t("重启记录")} · {restarts.length}
                </Text>
                {restarts.length === 0 ? (
                  <Text style={textStyle(theme, 11, true)}>{t("暂无重启记录")}</Text>
                ) : (
                  <ScrollView
                    horizontal
                    nestedScrollEnabled
                    showsHorizontalScrollIndicator
                    style={{ maxWidth: "100%" }}
                  >
                    <View
                      style={{
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                        borderRadius: 6,
                        overflow: "hidden",
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          backgroundColor: theme.colors.surface2,
                        }}
                      >
                        {RESTART_COLUMNS.map((column, columnIndex) => (
                          <View
                            key={column.label}
                            style={{
                              width: column.width,
                              paddingHorizontal: 8,
                              paddingVertical: 6,
                              borderRightWidth:
                                columnIndex === RESTART_COLUMNS.length - 1 ? 0 : 1,
                              borderRightColor: theme.colors.border,
                            }}
                          >
                            <Text
                              style={{
                                color: theme.colors.foreground,
                                fontSize: 11,
                                fontWeight: "600",
                              }}
                            >
                              {t(column.label)}
                            </Text>
                          </View>
                        ))}
                      </View>
                      {restarts.map((restart, index) => {
                        const restartStatus = asString(restart.status);
                        const stopReason = asString(restart.stop_reason);
                        const operatorId = asString(restart.requested_by);
                        const operatorType = asString(restart.operator_type);
                        const dispatchId = asNumber(restart.dispatch_id);
                        const dispatchAgent =
                          dispatchId !== undefined
                            ? dispatchAgents.get(dispatchId)
                            : undefined;
                        const agentId = asNumber(restart.agent_id) ?? dispatchAgent?.id;
                        const agentName =
                          asString(restart.agent_name) ||
                          dispatchAgent?.name ||
                          (agentId !== undefined ? agentNames.get(agentId) : "") ||
                          "";
                        const cells: { text: string; color: string; subtext?: string }[] = [
                          {
                            text: asString(restart.restart_round) || String(index + 1),
                            color: theme.colors.foreground,
                          },
                          {
                            text: restartStatus ? t(displayStatus(restartStatus)) : "—",
                            color:
                              restartStatus === "FAILED" || restartStatus === "ERROR"
                                ? theme.colors.statusDanger
                                : restartStatus === "STARTED"
                                  ? theme.colors.accent
                                  : theme.colors.foregroundMuted,
                            subtext: stopReason || undefined,
                          },
                          {
                            text:
                              agentId !== undefined
                                ? `${agentName || t("数字员工")} #${agentId}`
                                : dispatchId !== undefined
                                  ? `#${dispatchId}`
                                  : "—",
                            color:
                              agentId !== undefined
                                ? theme.colors.foreground
                                : theme.colors.foregroundMuted,
                          },
                          {
                            text: operatorId
                              ? `#${operatorId}${operatorType ? ` · ${t(displayStatus(operatorType))}` : ""}`
                              : "—",
                            color: operatorId
                              ? theme.colors.foreground
                              : theme.colors.foregroundMuted,
                          },
                          {
                            text: asString(restart.gmt_create)
                              ? formatDateTime(restart.gmt_create)
                              : "—",
                            color: theme.colors.foreground,
                          },
                          {
                            text: asString(restart.gmt_modified)
                              ? formatDateTime(restart.gmt_modified)
                              : "—",
                            color: theme.colors.foreground,
                          },
                        ];
                        return (
                          <View
                            key={String(asString(restart.id) || index)}
                            style={{
                              flexDirection: "row",
                              borderTopWidth: 1,
                              borderTopColor: theme.colors.border,
                              backgroundColor:
                                index % 2 === 1 ? theme.colors.surface0 : "transparent",
                            }}
                          >
                            {cells.map((cell, columnIndex) => (
                              <View
                                key={RESTART_COLUMNS[columnIndex]?.label ?? columnIndex}
                                style={{
                                  width: RESTART_COLUMNS[columnIndex]?.width,
                                  paddingHorizontal: 8,
                                  paddingVertical: 6,
                                  borderRightWidth:
                                    columnIndex === RESTART_COLUMNS.length - 1 ? 0 : 1,
                                  borderRightColor: theme.colors.border,
                                }}
                              >
                                <Text
                                  selectable
                                  translate={false}
                                  style={{ color: cell.color, fontSize: 11 }}
                                >
                                  {cell.text}
                                </Text>
                                {cell.subtext ? (
                                  <Text
                                    selectable
                                    translate={false}
                                    style={{
                                      color: theme.colors.statusDanger,
                                      fontSize: 10,
                                      lineHeight: 14,
                                    }}
                                  >
                                    {cell.subtext}
                                  </Text>
                                ) : null}
                              </View>
                            ))}
                          </View>
                        );
                      })}
                    </View>
                  </ScrollView>
                )}
              </View>
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
