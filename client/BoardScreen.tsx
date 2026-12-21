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
  connectionKeyRpc,
  listToolsRpc,
  WORKITEM_STATUS_CATEGORIES,
  type AutoWonderSettingsValues,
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
import { resolveSectionParam } from "./navigation";
import {
  boardNavigationIntentKey,
  boardRouteKey,
  invalidBoardRouteMemory,
  isNavigationIntentConsumed,
  isWorkspaceAvailable,
  planBoardRoute,
} from "./board-route";
import {
  chooseInitialNavigationMemory,
  locationEquals,
  navigationEntriesEqual,
  planInitialWorkspace,
  planWorkspaceFallback,
  readNavigationMemoryEntry,
  resolveInitialSection,
  type NavigationMemoryEntry,
} from "./navigation-memory";
import { awConnectionScope, awKey } from "./query";
import { AwScopeProvider } from "./scope";
import {
  flushNavigationMemory,
  pendingNavigationEntry,
  type SettingsSnapshot,
} from "./settings-sync";
import { useHostSettingsWriter } from "./useHostSettings";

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
const EMPTY_PARAMS: Record<string, string> = {};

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
        <SettingsPanel theme={theme} compact={compact} hostId={props.host.id} />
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
        <SettingsPanel theme={theme} compact={compact} hostId={props.host.id} />
      </ScrollView>
    );
  }

  const scope = awConnectionScope(props.host.id, settings);
  return (
    <WorkbenchContent
      {...props}
      scope={scope}
      settingsRevision={settings.revision}
      settingsValues={settings.values}
      reloadSettings={() => settings.reload()}
    />
  );
}

type ConnectionResolution =
  | { status: "loading" }
  | { status: "ready"; key: string; memory: NavigationMemoryEntry | null }
  | { status: "failed" };

function WorkbenchContent({
  theme,
  layout,
  host,
  scope,
  settingsRevision,
  settingsValues,
  reloadSettings,
  ...props
}: PluginScreenProps & {
  scope: string;
  settingsRevision: string;
  settingsValues: AutoWonderSettingsValues;
  reloadSettings: () => Promise<void>;
}) {
  const { t } = useI18n();
  const compact = layout.compact;
  const scrollRef = useRef<ScrollView>(null);
  const consumedIntentRef = useRef<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const settingsSnapshotRef = useRef<SettingsSnapshot>({
    revision: settingsRevision,
    values: settingsValues,
  });
  settingsSnapshotRef.current = { revision: settingsRevision, values: settingsValues };
  const getSettingsSnapshot = useCallback(() => settingsSnapshotRef.current, []);
  const intentKey = boardNavigationIntentKey(props.params);
  useEffect(() => {
    if (intentKey === null) consumedIntentRef.current = null;
  }, [intentKey]);
  const effectiveParams = isNavigationIntentConsumed(
    props.params,
    consumedIntentRef.current,
  )
    ? EMPTY_PARAMS
    : props.params;

  return (
    <>
      <ConnectionWorkbench
        key={scope}
        {...props}
        theme={theme}
        layout={layout}
        host={host}
        scope={scope}
        params={effectiveParams}
        reloadSettings={reloadSettings}
        getSettingsSnapshot={getSettingsSnapshot}
        consumedIntentRef={consumedIntentRef}
        scrollRef={scrollRef}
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
          hostId={host.id}
          showHeader={false}
          onSaved={() => {
            scrollRef.current?.scrollTo({ y: 0, animated: false });
          }}
        />
      </WideModal>
    </>
  );
}

function ConnectionWorkbench({
  theme,
  layout,
  host,
  params,
  scope,
  reloadSettings,
  getSettingsSnapshot,
  consumedIntentRef,
  scrollRef,
  onOpenSettings,
}: {
  theme: PluginScreenProps["theme"];
  layout: PluginScreenProps["layout"];
  host: PluginScreenProps["host"];
  params: PluginScreenProps["params"];
  scope: string;
  reloadSettings: () => Promise<void>;
  getSettingsSnapshot: () => SettingsSnapshot;
  consumedIntentRef: RefObject<string | null>;
  scrollRef: RefObject<ScrollView | null>;
  onOpenSettings: () => void;
}) {
  const { t } = useI18n();
  const resolveConnectionKey = useRpc(connectionKeyRpc);
  const { rememberNavigation } = useHostSettingsWriter(host.id);
  const reloadSettingsRef = useRef(reloadSettings);
  reloadSettingsRef.current = reloadSettings;
  const [connection, setConnection] = useState<ConnectionResolution>({
    status: "loading",
  });
  const [retryNonce, setRetryNonce] = useState(0);
  const staleAttemptsRef = useRef(0);

  useEffect(() => {
    let abandoned = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const initial = getSettingsSnapshot();
    const initialUrl =
      typeof initial.values.mcpUrl === "string" ? initial.values.mcpUrl.trim() : "";
    if (!initialUrl) {
      setConnection({ status: "failed" });
      return;
    }
    void (async () => {
      try {
        const response = await resolveConnectionKey({
          hostId: host.id,
          revision: initial.revision,
        });
        if (abandoned) return;
        if (response.status === "ready") {
          const current = getSettingsSnapshot();
          const currentUrl =
            typeof current.values.mcpUrl === "string"
              ? current.values.mcpUrl.trim()
              : "";
          if (!currentUrl) {
            setConnection({ status: "failed" });
            return;
          }
          const memory = chooseInitialNavigationMemory({
            pending: pendingNavigationEntry(host.id, response.key),
            server: response.memory,
            serverRevision: response.revision,
            currentRevision: current.revision,
            current: readNavigationMemoryEntry(
              current.values.navigationMemory,
              response.key,
            ),
          });
          setConnection({ status: "ready", key: response.key, memory });
          return;
        }
        if (response.status === "stale" && staleAttemptsRef.current < 4) {
          staleAttemptsRef.current += 1;
          void reloadSettingsRef.current();
          retryTimer = setTimeout(() => {
            if (!abandoned) setRetryNonce((value) => value + 1);
          }, 120);
          return;
        }
        setConnection({ status: "failed" });
      } catch {
        if (!abandoned) setConnection({ status: "failed" });
      }
    })();
    return () => {
      abandoned = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [getSettingsSnapshot, host.id, resolveConnectionKey, retryNonce]);

  if (connection.status === "loading") {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.colors.surface0,
          justifyContent: "center",
        }}
      >
        <Loading theme={theme} label={t("读取连接记忆…")} />
      </View>
    );
  }

  return (
    <WorkbenchSession
      theme={theme}
      layout={layout}
      host={host}
      params={params}
      scope={scope}
      connectionKey={connection.status === "ready" ? connection.key : null}
      initialMemory={connection.status === "ready" ? connection.memory : null}
      getSettingsSnapshot={getSettingsSnapshot}
      rememberNavigation={rememberNavigation}
      consumedIntentRef={consumedIntentRef}
      scrollRef={scrollRef}
      onOpenSettings={onOpenSettings}
    />
  );
}

function WorkbenchSession({
  theme,
  layout,
  host,
  params,
  scope,
  connectionKey,
  initialMemory,
  getSettingsSnapshot,
  rememberNavigation,
  consumedIntentRef,
  scrollRef,
  onOpenSettings,
}: {
  theme: PluginScreenProps["theme"];
  layout: PluginScreenProps["layout"];
  host: PluginScreenProps["host"];
  params: PluginScreenProps["params"];
  scope: string;
  connectionKey: string | null;
  initialMemory: NavigationMemoryEntry | null;
  getSettingsSnapshot: () => SettingsSnapshot;
  rememberNavigation: (input: {
    connectionKey: string;
    entry: NavigationMemoryEntry;
    mode?: "select" | "repair";
    expectedEntry?: NavigationMemoryEntry | null;
    base?: SettingsSnapshot;
  }) => Promise<void>;
  consumedIntentRef: RefObject<string | null>;
  scrollRef: RefObject<ScrollView | null>;
  onOpenSettings: () => void;
}) {
  const { t } = useI18n();
  const call = useRpc(callToolRpc);
  const listTools = useRpc(listToolsRpc);
  const queryClient = useQueryClient();
  const compact = layout.compact;
  const openRequestRef = useRef(0);
  const activeRef = useRef(true);
  const appliedIntentRef = useRef<string | null>(null);
  const lastMemoryRef = useRef<NavigationMemoryEntry | null>(initialMemory);
  const [active, setActive] = useState(() => resolveInitialSection(params, initialMemory));
  const [workspaceId, setWorkspaceId] = useState<number | null>(null);
  const [initialized, setInitialized] = useState(false);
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
  const navigationIntentKey = boardNavigationIntentKey(params);
  const explicitSection = resolveSectionParam(params?.section);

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
  const activeWorkspaceId =
    workspaceId !== null && isWorkspaceAvailable(projects, workspaceId) ? workspaceId : null;
  const currentProject = projects.find((project) => asNumber(project.id) === activeWorkspaceId);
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
    activeRef.current = true;
    return () => {
      activeRef.current = false;
      openRequestRef.current += 1;
      flushNavigationMemory(host.id);
    };
  }, [host.id]);

  const consumePendingIntent = useCallback(() => {
    if (
      navigationIntentKey &&
      consumedIntentRef.current !== navigationIntentKey
    ) {
      consumedIntentRef.current = navigationIntentKey;
    }
  }, [consumedIntentRef, navigationIntentKey]);

  const remember = useCallback(
    (
      entry: NavigationMemoryEntry,
      options?: { mode?: "select" | "repair"; expected?: NavigationMemoryEntry | null },
    ) => {
      if (!activeRef.current) return;
      if (navigationEntriesEqual(lastMemoryRef.current, entry)) return;
      lastMemoryRef.current = entry;
      if (!connectionKey) return;
      void rememberNavigation({
        connectionKey,
        entry,
        mode: options?.mode ?? "select",
        expectedEntry: options?.expected ?? null,
        base: getSettingsSnapshot(),
      });
    },
    [connectionKey, getSettingsSnapshot, rememberNavigation],
  );

  useEffect(() => {
    if (!navigationIntentKey) {
      appliedIntentRef.current = null;
      return;
    }
    if (consumedIntentRef.current === navigationIntentKey) return;
    if (appliedIntentRef.current === navigationIntentKey) return;
    appliedIntentRef.current = navigationIntentKey;
    if (!explicitSection) return;
    setActive(explicitSection);
    cancelPendingOpen();
    setDetail(null);
    setDetailRunner(null);
    setDrilldown(null);
  }, [
    navigationIntentKey,
    explicitSection,
    consumedIntentRef,
    cancelPendingOpen,
  ]);

  useEffect(() => {
    if (initialized) return;
    if (projectsQuery.isLoading || projectsQuery.isError) return;
    const plan = planInitialWorkspace(params, initialMemory, projects, true);
    if (plan.status !== "ready") return;
    setWorkspaceId(plan.workspaceId);
    setInitialized(true);
    if (plan.repair) {
      remember(plan.repair.entry, {
        mode: "repair",
        expected: plan.repair.expected,
      });
    }
  }, [
    initialized,
    projectsQuery.isLoading,
    projectsQuery.isError,
    projects,
    params,
    initialMemory,
    remember,
  ]);

  useEffect(() => {
    if (!initialized) return;
    if (projectsQuery.isLoading || projectsQuery.isError) return;
    if (workspaceId === null) {
      if (projects.length === 0) return;
      const recovery = planInitialWorkspace(
        params,
        lastMemoryRef.current,
        projects,
        true,
      );
      if (recovery.status !== "ready") return;
      setWorkspaceId(recovery.workspaceId);
      if (recovery.repair) {
        remember(recovery.repair.entry, {
          mode: "repair",
          expected: recovery.repair.expected,
        });
      }
      return;
    }
    const stillValid = isWorkspaceAvailable(projects, workspaceId);
    if (!stillValid) {
      // The selected workspace disappeared or lost access: close anything bound to it.
      cancelPendingOpen();
      setDetail(null);
      setDetailRunner(null);
      setDrilldown(null);
      const fallback = planWorkspaceFallback(
        { workspaceId, section: active },
        active,
        projects,
      );
      if (fallback.status === "ready") {
        setWorkspaceId(fallback.workspaceId);
        const expected = lastMemoryRef.current;
        remember(
          { workspaceId: fallback.workspaceId, section: active },
          { mode: "repair", expected },
        );
      } else {
        setWorkspaceId(null);
      }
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
    initialized,
    projects,
    workspaceId,
    active,
    opening,
    projectsQuery.isLoading,
    projectsQuery.isError,
    cancelPendingOpen,
    params,
    remember,
    t,
  ]);

  const openWorkitemById = useCallback(
    async (targetWorkspaceId: number, workitemId: number) => {
      consumePendingIntent();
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
        if (!activeRef.current || requestToken !== openRequestRef.current) return;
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
        remember({ workspaceId: targetWorkspaceId, section: "workitems" });
        setDetail({
          workspaceId: targetWorkspaceId,
          resource: workitemResource,
          item: withAssigneeLabel(asRecord(response.data)),
          decorateItem: withAssigneeLabel,
        });
        setOpening(null);
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      } catch (error) {
        if (!activeRef.current || requestToken !== openRequestRef.current) return;
        setOpening(null);
        setOpenError({
          workspaceId: targetWorkspaceId,
          workitemId,
          message: errorMessage(error),
        });
      }
    },
    [call, cancelPendingOpen, consumePendingIntent, remember, scrollRef, t],
  );

  useEffect(() => {
    if (!initialized) return;
    if (projectsQuery.isLoading || projectsQuery.isError) return;
    const routeKey = boardRouteKey(params);
    if (!routeKey) return;
    if (
      navigationIntentKey &&
      consumedIntentRef.current === navigationIntentKey
    ) {
      return;
    }
    const plan = planBoardRoute(params, projects, activeWorkspaceId);
    if (plan.kind === "wait") return;
    consumePendingIntent();
    cancelPendingOpen();
    if (plan.kind === "invalid") {
      if (plan.workitemId !== null) {
        setOpenError({
          workspaceId: plan.workspaceId,
          workitemId: plan.workitemId,
          message: t("目标工作区不可用或无权限"),
        });
        return;
      }
      const landed = invalidBoardRouteMemory(plan, explicitSection, activeWorkspaceId);
      if (landed) remember(landed);
      return;
    }
    if (plan.kind === "select-workspace") {
      setWorkspaceId(plan.workspaceId);
      const section = resolveSectionParam(params?.section) ?? active;
      remember({ workspaceId: plan.workspaceId, section });
      return;
    }
    if (plan.kind === "open") {
      void openWorkitemById(plan.workspaceId, plan.workitemId);
    }
  }, [
    params,
    navigationIntentKey,
    initialized,
    activeWorkspaceId,
    active,
    projects,
    projectsQuery.isLoading,
    projectsQuery.isError,
    consumedIntentRef,
    consumePendingIntent,
    cancelPendingOpen,
    openWorkitemById,
    remember,
    t,
  ]);

  useEffect(() => {
    if (!initialized || workspaceId === null) return;
    if (!navigationIntentKey || !explicitSection) return;
    if (consumedIntentRef.current === navigationIntentKey) return;
    // Workitem deep links persist their destination only after successfully opening.
    if (params?.workitemId !== undefined) return;
    if (params?.workspaceId !== undefined) return;
    consumedIntentRef.current = navigationIntentKey;
    remember({ workspaceId, section: explicitSection });
  }, [
    initialized,
    workspaceId,
    navigationIntentKey,
    explicitSection,
    params?.workitemId,
    params?.workspaceId,
    consumedIntentRef,
    remember,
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
      if (workspaceId === null || !isWorkspaceAvailable(projects, workspaceId)) return;
      consumePendingIntent();
      cancelPendingOpen();
      setDetail({ workspaceId, resource, item, decorateItem });
    },
    [workspaceId, projects, consumePendingIntent, cancelPendingOpen],
  );

  const openWorkitemDetail = useCallback(
    (item: Record<string, unknown>) => {
      openDetail(item, workitemResource, withAssigneeLabel);
    },
    [openDetail],
  );

  const navigate = useCallback(
    (section: string, nextParams?: Record<string, string>) => {
      consumePendingIntent();
      cancelPendingOpen();
      setDetail(null);
      setDetailRunner(null);
      setActive(section);
      setDrilldown(nextParams ? { section, params: nextParams, nonce: Date.now() } : null);
      if (
        workspaceId !== null &&
        isWorkspaceAvailable(projects, workspaceId) &&
        !locationEquals({ workspaceId, section: active }, { workspaceId, section })
      ) {
        remember({ workspaceId, section });
      }
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    },
    [
      active,
      cancelPendingOpen,
      consumePendingIntent,
      scrollRef,
      workspaceId,
      projects,
      remember,
    ],
  );

  function selectWorkspace(id: number) {
    consumePendingIntent();
    if (!isWorkspaceAvailable(projects, id)) return;
    cancelPendingOpen();
    setDetail(null);
    setDetailRunner(null);
    setDrilldown(null);
    setWorkspaceId(id);
    if (!locationEquals({ workspaceId, section: active }, { workspaceId: id, section: active })) {
      remember({ workspaceId: id, section: active });
    }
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
    <AwScopeProvider scope={scope} hostId={host.id} workspaceId={activeWorkspaceId}>
      <WorkbenchShell
        theme={theme}
        compact={compact}
        serverLabel={serverLabel}
        toolCount={tools.length}
        projects={projects}
        workspaceId={activeWorkspaceId}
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

          {activeWorkspaceId !== null && !projectsQuery.isLoading && !projectsQuery.error ? (
            <View key={`${scope}:${activeWorkspaceId}`} style={{ gap: 12 }}>
              {active === "overview" ? (
                <Overview
                  workspaceId={activeWorkspaceId}
                  theme={theme}
                  compact={compact}
                  onNavigate={navigate}
                  onOpenWorkitem={(id) => void openWorkitemById(activeWorkspaceId, id)}
                />
              ) : null}
              {active === "workitems" ? (
                <WorkitemsSection
                  key={`workitems-${activeWorkspaceId}-${
                    drilldownActive
                      ? JSON.stringify(drilldownActive) + (drilldown?.nonce ?? 0)
                      : "default"
                  }`}
                  workspaceId={activeWorkspaceId}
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
                  workspaceId={activeWorkspaceId}
                  theme={theme}
                  compact={compact}
                  tools={tools}
                  onOpenWorkitem={(workitemId) => {
                    void openWorkitemById(activeWorkspaceId, workitemId);
                  }}
                />
              ) : null}
              {active === "status-templates" ? (
                <StatusTemplatesSection
                  workspaceId={activeWorkspaceId}
                  theme={theme}
                  compact={compact}
                />
              ) : null}
              {active === "tools" ? (
                <AllTools
                  workspaceId={activeWorkspaceId}
                  tools={tools}
                  theme={theme}
                  compact={compact}
                />
              ) : null}
              {active === "memories" ? (
                <MemorySection
                  workspaceId={activeWorkspaceId}
                  theme={theme}
                  compact={compact}
                  tools={tools}
                  onOpenDetail={openDetail}
                />
              ) : null}
              {active === "scheduled-tasks" ? (
                <ScheduledTaskSection
                  workspaceId={activeWorkspaceId}
                  theme={theme}
                  compact={compact}
                  tools={tools}
                  onOpenDetail={openDetail}
                />
              ) : null}
              {active === "executors" ? (
                <ExecutorSection
                  workspaceId={activeWorkspaceId}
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
                      workspaceId={activeWorkspaceId}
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

      {detail && detail.workspaceId === activeWorkspaceId ? (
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
          key={`${scope}:${activeWorkspaceId ?? workspaceId ?? "none"}:${detailRunner.tool.name}`}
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
