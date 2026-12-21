import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { useRpc, useSettings } from "@getpaseo/plugin/client";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { ScrollView, View } from "react-native";
import {
  autowonderSettings,
  callToolRpc,
  listToolsRpc,
  WORKITEM_STATUS_CATEGORIES,
  type ToolDescriptor,
} from "../shared/contracts";
import { AllTools } from "./AllTools";
import { ExecutionsSection } from "./ExecutionsSection";
import { ExecutorSection } from "./ExecutorSection";
import { MemorySection } from "./MemorySection";
import { NotificationCenter } from "./NotificationCenter";
import { Overview } from "./Overview";
import { ResourceSection, type ResourceDef } from "./ResourceSection";
import { EntityDetailModal } from "./resource/EntityDetail";
import { ScheduledTaskSection } from "./ScheduledTaskSection";
import { SettingsPanel } from "./SettingsScreen";
import { StatusTemplatesSection } from "./StatusTemplatesSection";
import { ToolRunner } from "./ToolRunner";
import { WideModal } from "./WideModal";
import { WorkbenchShell } from "./shell/WorkbenchShell";
import { WorkitemsSection } from "./workitems/WorkitemsSection";
import type { MineTab, RiskFilter, StatusFilter } from "./workitems/model";
import { allResources, workitemResource } from "./resources";
import { Button, Empty, ErrorBox, Loading } from "./components";
import { useI18n } from "./i18n";
import { asNumber, asRecord, errorMessage, listItems, withAssigneeLabel } from "./lib";
import { DEFAULT_SECTION, resolveSectionParam } from "./navigation";
import { boardRouteKey, isWorkspaceAvailable, planBoardRoute } from "./board-route";
import { awConnectionScope, awKey } from "./query";
import { AwScopeProvider } from "./scope";

interface DetailState {
  workspaceId: number;
  resource: ResourceDef;
  item: Record<string, unknown>;
  decorateItem?: (item: Record<string, unknown>) => Record<string, unknown>;
}

interface OpenError {
  workspaceId: number;
  workitemId: number;
  message: string;
}

function isStatusFilter(value: string | undefined): value is StatusFilter {
  return value === "all" || WORKITEM_STATUS_CATEGORIES.some((category) => category === value);
}

const RISK_VALUES = new Set(["stuck", "pending", "failed", "scheduled", "stale"]);
const MINE_VALUES = new Set(["all", "pending", "created", "assigned", "watched", "commented"]);

export function BoardScreen(props: PluginScreenProps) {
  const { t } = useI18n();
  const settings = useSettings(autowonderSettings);
  const { theme, layout } = props;
  const compact = layout.compact;

  if (settings.status === "loading") {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0, justifyContent: "center" }}>
        <Loading theme={theme} label={t("读取 AutoWonder 配置…")} />
      </View>
    );
  }

  if (settings.status === "error") {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface0, padding: 20 }}>
        <ErrorBox error={settings.error} theme={theme} onRetry={() => void settings.reload()} />
      </View>
    );
  }

  if (settings.status === "invalid") {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
        contentContainerStyle={{ padding: compact ? 16 : 24, paddingBottom: 40 }}
      >
        <SettingsPanel theme={theme} compact={compact} />
      </ScrollView>
    );
  }

  const mcpUrl = settings.values.mcpUrl.trim();
  if (!mcpUrl) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
        contentContainerStyle={{ padding: compact ? 16 : 24, paddingBottom: 40 }}
      >
        <SettingsPanel theme={theme} compact={compact} />
      </ScrollView>
    );
  }

  const scope = awConnectionScope(props.host.id, settings);
  return <WorkbenchContent {...props} scope={scope} />;
}

function WorkbenchContent(props: PluginScreenProps & { scope: string }) {
  const { t } = useI18n();
  const { theme, layout, scope } = props;
  const compact = layout.compact;
  const scrollRef = useRef<ScrollView>(null);
  const handledRouteRef = useRef<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <>
      <WorkbenchSession
        key={scope}
        {...props}
        scrollRef={scrollRef}
        handledRouteRef={handledRouteRef}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      <WideModal
        title={t("AutoWonder 设置")}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        maxWidth={760}
      >
        <SettingsPanel
          theme={theme}
          compact={compact}
          showHeader={false}
          onSaved={() => {
            scrollRef.current?.scrollTo({ y: 0, animated: false });
          }}
        />
      </WideModal>
    </>
  );
}

function WorkbenchSession({
  theme,
  layout,
  params,
  scope,
  scrollRef,
  handledRouteRef,
  onOpenSettings,
}: PluginScreenProps & {
  scope: string;
  scrollRef: RefObject<ScrollView | null>;
  handledRouteRef: RefObject<string | null>;
  onOpenSettings: () => void;
}) {
  const { t } = useI18n();
  const call = useRpc(callToolRpc);
  const listTools = useRpc(listToolsRpc);
  const queryClient = useQueryClient();
  const compact = layout.compact;
  const openRequestRef = useRef(0);
  const [active, setActive] = useState(() => resolveSectionParam(params?.section) ?? DEFAULT_SECTION);
  const [workspaceId, setWorkspaceId] = useState<number | null>(null);
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [detailRunner, setDetailRunner] = useState<{
    tool: ToolDescriptor;
    preset: Record<string, unknown>;
  } | null>(null);
  const [drilldown, setDrilldown] = useState<{
    section: string;
    params: Record<string, string>;
    nonce: number;
  } | null>(null);
  const [opening, setOpening] = useState<{ workspaceId: number; workitemId: number } | null>(null);
  const [openError, setOpenError] = useState<OpenError | null>(null);

  const projectsQuery = useQuery({
    queryKey: awKey(scope, "projects"),
    queryFn: async () => {
      const response = await call({ name: "autowonder.list_projects", arguments: {} });
      if (response.isError) throw new Error(response.contentText ?? t("工作区加载失败"));
      return response.data;
    },
    retry: 1,
  });

  const toolsQuery = useQuery({
    queryKey: awKey(scope, "tools"),
    queryFn: () => listTools({}),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const projects = useMemo(() => listItems(projectsQuery.data), [projectsQuery.data]);
  const tools: ToolDescriptor[] = toolsQuery.data?.tools ?? [];
  const currentProject = projects.find((project) => asNumber(project.id) === workspaceId);
  const serverLabel = [toolsQuery.data?.serverName, toolsQuery.data?.serverVersion]
    .filter(Boolean)
    .join(" ");
  const fetchingCount = useIsFetching({ queryKey: ["aw", scope] });
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  const projectsReadyRef = useRef(false);
  projectsReadyRef.current = !projectsQuery.isLoading && !projectsQuery.isError;

  const cancelPendingOpen = useCallback(() => {
    openRequestRef.current += 1;
    setOpening(null);
    setOpenError(null);
  }, []);

  useEffect(() => {
    const section = resolveSectionParam(params?.section);
    if (!section) return;
    setActive(section);
    cancelPendingOpen();
    setDetail(null);
    setDetailRunner(null);
    setDrilldown(null);
  }, [params?.section, cancelPendingOpen]);

  useEffect(() => {
    if (projectsQuery.isLoading || projectsQuery.isError) return;
    const stillValid =
      workspaceId !== null && projects.some((project) => asNumber(project.id) === workspaceId);
    if (!stillValid) {
      // The selected workspace disappeared or lost access: close anything bound to it.
      if (workspaceId !== null) {
        cancelPendingOpen();
        setDetail(null);
        setDetailRunner(null);
        setDrilldown(null);
      }
      setWorkspaceId(projects.length > 0 ? (asNumber(projects[0]?.id) ?? null) : null);
    }
    if (opening && !isWorkspaceAvailable(projects, opening.workspaceId)) {
      cancelPendingOpen();
      setOpenError({
        workspaceId: opening.workspaceId,
        workitemId: opening.workitemId,
        message: t("目标工作区不可用或无权限"),
      });
    }
  }, [
    projects,
    workspaceId,
    opening,
    projectsQuery.isLoading,
    projectsQuery.isError,
    cancelPendingOpen,
    t,
  ]);

  const openWorkitemById = useCallback(
    async (targetWorkspaceId: number, workitemId: number) => {
      if (
        projectsReadyRef.current &&
        !isWorkspaceAvailable(projectsRef.current, targetWorkspaceId)
      ) {
        cancelPendingOpen();
        setOpenError({
          workspaceId: targetWorkspaceId,
          workitemId,
          message: t("目标工作区不可用或无权限"),
        });
        return;
      }
      const requestToken = ++openRequestRef.current;
      setOpening({ workspaceId: targetWorkspaceId, workitemId });
      setOpenError(null);
      try {
        const response = await call({
          name: "autowonder.get_workitem",
          arguments: { workspaceId: targetWorkspaceId, id: workitemId },
        });
        if (response.isError) {
          throw new Error(response.contentText ?? t("工单加载失败"));
        }
        if (requestToken !== openRequestRef.current) return;
        if (
          projectsReadyRef.current &&
          !isWorkspaceAvailable(projectsRef.current, targetWorkspaceId)
        ) {
          setOpening(null);
          setOpenError({
            workspaceId: targetWorkspaceId,
            workitemId,
            message: t("目标工作区不可用或无权限"),
          });
          return;
        }
        setWorkspaceId(targetWorkspaceId);
        setActive("workitems");
        setDrilldown(null);
        setDetail({
          workspaceId: targetWorkspaceId,
          resource: workitemResource,
          item: withAssigneeLabel(asRecord(response.data)),
          decorateItem: withAssigneeLabel,
        });
        setOpening(null);
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      } catch (error) {
        if (requestToken !== openRequestRef.current) return;
        setOpening(null);
        setOpenError({
          workspaceId: targetWorkspaceId,
          workitemId,
          message: errorMessage(error),
        });
      }
    },
    [call, cancelPendingOpen, scrollRef, t],
  );

  useEffect(() => {
    if (projectsQuery.isLoading || projectsQuery.isError) return;
    const routeKey = boardRouteKey(params);
    if (!routeKey || handledRouteRef.current === routeKey) return;
    const plan = planBoardRoute(params, projects, workspaceId);
    if (plan.kind === "wait") return;
    handledRouteRef.current = routeKey;
    cancelPendingOpen();
    if (plan.kind === "invalid") {
      if (plan.workitemId !== null) {
        setOpenError({
          workspaceId: plan.workspaceId,
          workitemId: plan.workitemId,
          message: t("目标工作区不可用或无权限"),
        });
      }
      return;
    }
    if (plan.kind === "select-workspace") {
      setWorkspaceId(plan.workspaceId);
      return;
    }
    if (plan.kind === "open") {
      void openWorkitemById(plan.workspaceId, plan.workitemId);
    }
  }, [
    params,
    workspaceId,
    projects,
    projectsQuery.isLoading,
    projectsQuery.isError,
    handledRouteRef,
    cancelPendingOpen,
    openWorkitemById,
    t,
  ]);

  const closeDetail = useCallback(() => {
    openRequestRef.current += 1;
    setOpening(null);
    setDetail(null);
  }, []);

  const openDetail = useCallback(
    (
      item: Record<string, unknown>,
      resource: ResourceDef,
      decorateItem?: (entry: Record<string, unknown>) => Record<string, unknown>,
    ) => {
      if (workspaceId === null) return;
      cancelPendingOpen();
      setDetail({ workspaceId, resource, item, decorateItem });
    },
    [workspaceId, cancelPendingOpen],
  );

  const openWorkitemDetail = useCallback(
    (item: Record<string, unknown>) => {
      openDetail(item, workitemResource, withAssigneeLabel);
    },
    [openDetail],
  );

  const navigate = useCallback(
    (section: string, nextParams?: Record<string, string>) => {
      cancelPendingOpen();
      setDetail(null);
      setDetailRunner(null);
      setActive(section);
      setDrilldown(nextParams ? { section, params: nextParams, nonce: Date.now() } : null);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    },
    [cancelPendingOpen, scrollRef],
  );

  function selectWorkspace(id: number) {
    cancelPendingOpen();
    setDetail(null);
    setDetailRunner(null);
    setDrilldown(null);
    setWorkspaceId(id);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  function refreshAll() {
    void queryClient.invalidateQueries({ queryKey: ["aw", scope] });
  }

  function closeDetailRunner() {
    setDetailRunner(null);
  }

  const drilldownActive =
    drilldown && drilldown.section === active ? drilldown.params : undefined;
  const initialStatusFilter =
    drilldownActive?.statusCategory && isStatusFilter(drilldownActive.statusCategory)
      ? drilldownActive.statusCategory
      : undefined;
  const initialRiskFilter =
    drilldownActive?.risk && RISK_VALUES.has(drilldownActive.risk)
      ? (drilldownActive.risk as RiskFilter)
      : undefined;
  const initialMineTab =
    drilldownActive?.mineTab && MINE_VALUES.has(drilldownActive.mineTab)
      ? (drilldownActive.mineTab as MineTab)
      : undefined;

  return (
    <AwScopeProvider scope={scope} workspaceId={workspaceId}>
      <WorkbenchShell
        theme={theme}
        compact={compact}
        serverLabel={serverLabel}
        toolCount={tools.length}
        projects={projects}
        workspaceId={workspaceId}
        currentProject={currentProject}
        active={active}
        onNavigate={navigate}
        onSelectWorkspace={selectWorkspace}
        onRefresh={refreshAll}
        refreshing={fetchingCount > 0}
        onOpenSettings={onOpenSettings}
      >
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1, minWidth: 0 }}
          contentContainerStyle={{
            padding: compact ? 12 : 18,
            paddingBottom: compact ? 32 : 48,
            gap: 12,
          }}
        >
          {openError ? (
            <ErrorBox
              error={new Error(openError.message)}
              theme={theme}
              onRetry={() => void openWorkitemById(openError.workspaceId, openError.workitemId)}
            />
          ) : null}
          {opening ? <Loading theme={theme} label={t("打开工单…")} /> : null}
          {projectsQuery.isLoading ? <Loading theme={theme} label={t("读取工作区…")} /> : null}
          {projectsQuery.error ? (
            <ErrorBox
              error={projectsQuery.error}
              theme={theme}
              onRetry={() => void projectsQuery.refetch()}
            />
          ) : null}
          {toolsQuery.error ? (
            <ErrorBox
              error={new Error(
                t("工具清单加载失败：{{error}}", { error: errorMessage(toolsQuery.error) }),
              )}
              theme={theme}
              onRetry={() => void toolsQuery.refetch()}
            />
          ) : null}

          {!projectsQuery.isLoading && !projectsQuery.error && projects.length === 0 ? (
            <Empty
              title="当前 MCP 没有可访问的工作区"
              hint="请确认 MCP URL 对应的账号拥有 AutoWonder 工作区权限。"
              theme={theme}
              action={
                <Button label="打开设置" theme={theme} onPress={onOpenSettings} />
              }
            />
          ) : null}

          {workspaceId !== null && !projectsQuery.isLoading && !projectsQuery.error ? (
            <View key={`${scope}:${workspaceId}`} style={{ gap: 12 }}>
              {active === "overview" ? (
                <Overview
                  workspaceId={workspaceId}
                  theme={theme}
                  compact={compact}
                  onNavigate={navigate}
                  onOpenWorkitem={(id) => void openWorkitemById(workspaceId, id)}
                />
              ) : null}
              {active === "workitems" ? (
                <WorkitemsSection
                  key={`workitems-${workspaceId}-${
                    drilldownActive
                      ? JSON.stringify(drilldownActive) + (drilldown?.nonce ?? 0)
                      : "default"
                  }`}
                  workspaceId={workspaceId}
                  theme={theme}
                  compact={compact}
                  tools={tools}
                  onOpenDetail={openWorkitemDetail}
                  initialStatusFilter={initialStatusFilter}
                  initialRiskFilter={initialRiskFilter ?? null}
                  initialMineTab={initialMineTab}
                />
              ) : null}
              {active === "notifications" ? (
                <NotificationCenter
                  theme={theme}
                  compact={compact}
                  onOpenWorkitem={(targetWorkspaceId, workitemId) => {
                    void openWorkitemById(targetWorkspaceId, workitemId);
                  }}
                />
              ) : null}
              {active === "executions" ? (
                <ExecutionsSection
                  workspaceId={workspaceId}
                  theme={theme}
                  compact={compact}
                  tools={tools}
                  onOpenWorkitem={(workitemId) => {
                    void openWorkitemById(workspaceId, workitemId);
                  }}
                />
              ) : null}
              {active === "status-templates" ? (
                <StatusTemplatesSection
                  workspaceId={workspaceId}
                  theme={theme}
                  compact={compact}
                />
              ) : null}
              {active === "tools" ? (
                <AllTools
                  workspaceId={workspaceId}
                  tools={tools}
                  theme={theme}
                  compact={compact}
                />
              ) : null}
              {active === "memories" ? (
                <MemorySection
                  workspaceId={workspaceId}
                  theme={theme}
                  compact={compact}
                  tools={tools}
                  onOpenDetail={openDetail}
                />
              ) : null}
              {active === "scheduled-tasks" ? (
                <ScheduledTaskSection
                  workspaceId={workspaceId}
                  theme={theme}
                  compact={compact}
                  tools={tools}
                  onOpenDetail={openDetail}
                />
              ) : null}
              {active === "executors" ? (
                <ExecutorSection
                  workspaceId={workspaceId}
                  theme={theme}
                  compact={compact}
                  tools={tools}
                  onOpenDetail={openDetail}
                />
              ) : null}
              {allResources
                .filter(
                  (resource) =>
                    resource.id !== "workitems" &&
                    resource.id !== "memories" &&
                    resource.id !== "scheduled-tasks" &&
                    resource.id !== "executors",
                )
                .map((resource) =>
                  active === resource.id ? (
                    <ResourceSection
                      key={resource.id}
                      resource={resource}
                      workspaceId={workspaceId}
                      theme={theme}
                      compact={compact}
                      tools={tools}
                      onOpenDetail={openDetail}
                    />
                  ) : null,
                )}
            </View>
          ) : null}
        </ScrollView>
      </WorkbenchShell>

      {detail && detail.workspaceId === workspaceId ? (
        <EntityDetailModal
          key={`${scope}:${detail.workspaceId}:${detail.resource.id}:${String(detail.item.id)}`}
          open
          item={detail.item}
          resource={detail.resource}
          workspaceId={detail.workspaceId}
          theme={theme}
          compact={compact}
          tools={tools}
          decorateItem={detail.decorateItem}
          onClose={closeDetail}
          onAction={(toolName, preset) => {
            const tool = tools.find((candidate) => candidate.name === toolName);
            if (!tool) return;
            cancelPendingOpen();
            setDetail(null);
            setDetailRunner({
              tool,
              preset: { workspaceId: detail.workspaceId, ...preset },
            });
          }}
        />
      ) : null}

      {detailRunner ? (
        <ToolRunner
          key={`${scope}:${workspaceId}:${detailRunner.tool.name}`}
          open
          tool={detailRunner.tool}
          preset={detailRunner.preset}
          theme={theme}
          onClose={closeDetailRunner}
        />
      ) : null}
    </AwScopeProvider>
  );
}
