import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { useRpc, useSettings } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/react-native";
import { SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { Text } from "./Text";
import {
  autowonderSettings,
  autowonderSettingsSchema,
  pingRpc,
  type AutoWonderSettingsValues,
} from "../shared/contracts";
import {
  Button,
  Chip,
  Divider,
  Input,
  LabeledField,
  Loading,
  Row,
  SectionHeader,
  textStyle,
} from "./components";
import { errorMessage } from "./lib";
import {
  I18nProvider,
  preferenceFromSettings,
  useI18n,
  type UiLocalePreference,
} from "./i18n";
import {
  buildVisiblePatch,
  draftFromVisible,
  planDraftSync,
  visibleSettingsValues,
  type SettingsDraftState,
  type VisibleSettingsField,
  type VisibleSettingsValues,
} from "./settings-draft";
import { useHostSettingsWriter } from "./useHostSettings";

interface TestState {
  ok: boolean;
  message: string;
}

function describeTest(
  result: {
    ok: boolean;
    toolCount: number;
    serverName?: string;
    serverVersion?: string;
    protocolVersion?: string;
    error?: string;
  },
  t: (text: string, values?: Record<string, string | number | boolean>) => string,
): TestState {
  if (!result.ok) return { ok: false, message: result.error ?? t("连接失败") };
  const name = result.serverName ?? "AutoWonder";
  const version = result.serverVersion ? ` ${result.serverVersion}` : "";
  return {
    ok: true,
    message: t("连接成功：{{name}}{{version}}，共 {{count}} 个工具{{protocol}}", {
      name,
      version,
      count: result.toolCount,
      protocol: result.protocolVersion ? ` (MCP ${result.protocolVersion})` : "",
    }),
  };
}

function SettingsGroup({
  title,
  description,
  children,
  theme,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  theme: PluginSurfaceProps["theme"];
}) {
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 10,
        backgroundColor: theme.colors.surface1,
        padding: 12,
        gap: 10,
      }}
    >
      <View style={{ gap: 3 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
          {title}
        </Text>
        {description ? (
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, lineHeight: 17 }}>
            {description}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function SettingsPanel({
  theme,
  compact,
  hostId,
  onSaved,
  showHeader = true,
}: {
  theme: PluginSurfaceProps["theme"];
  compact: boolean;
  hostId: string;
  onSaved?: (values: AutoWonderSettingsValues) => void;
  showHeader?: boolean;
}) {
  const settings = useSettings(autowonderSettings);
  const ping = useRpc(pingRpc);
  const { savePatch } = useHostSettingsWriter(hostId);
  const toast = useToast();
  const { t } = useI18n();
  const [url, setUrl] = useState("");
  const [webBaseUrl, setWebBaseUrl] = useState("");
  const [pollSeconds, setPollSeconds] = useState("60");
  const [riskRadarEnabled, setRiskRadarEnabled] = useState(true);
  const [documentCliConsent, setDocumentCliConsent] = useState(false);
  const [uiLocale, setUiLocale] = useState<UiLocalePreference>("auto");
  const [reveal, setReveal] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testState, setTestState] = useState<TestState | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [webError, setWebError] = useState<string | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const storedRef = useRef<VisibleSettingsValues | null>(null);
  const dirtyRef = useRef<Set<VisibleSettingsField>>(new Set());
  const testSequenceRef = useRef(0);

  const ready = settings.status === "ready" ? settings : null;
  const readyMcpUrl = ready ? ready.values.mcpUrl : null;
  const readyWebBaseUrl = ready ? ready.values.webBaseUrl : null;
  const readyPollInterval = ready ? ready.values.pollIntervalSeconds : null;
  const readyRiskRadarEnabled = ready ? ready.values.riskRadarEnabled : null;
  const readyDocumentCliConsent = ready ? ready.values.documentCliConsent : null;
  const readyUiLocale = ready ? ready.values.uiLocale : null;

  useEffect(() => {
    if (settings.status !== "ready") return;
    const nextStored = visibleSettingsValues(settings.values);
    const previous = storedRef.current;
    const currentDraft: SettingsDraftState = {
      url,
      webBaseUrl,
      pollSeconds,
      riskRadarEnabled,
      documentCliConsent,
      uiLocale,
    };
    const result = planDraftSync({
      previousStored: previous,
      nextStored,
      draft: currentDraft,
      dirty: dirtyRef.current,
    });
    storedRef.current = nextStored;
    if (previous === null) {
      dirtyRef.current.clear();
      setUrl(nextStored.mcpUrl);
      setWebBaseUrl(nextStored.webBaseUrl);
      setPollSeconds(String(nextStored.pollIntervalSeconds));
      setRiskRadarEnabled(nextStored.riskRadarEnabled);
      setDocumentCliConsent(nextStored.documentCliConsent);
      setUiLocale(nextStored.uiLocale);
      setLocalError(null);
      setWebError(null);
      setPollError(null);
      return;
    }
    if (!result.changed) return;
    setUrl(result.draft.url);
    setWebBaseUrl(result.draft.webBaseUrl);
    setPollSeconds(result.draft.pollSeconds);
    setRiskRadarEnabled(result.draft.riskRadarEnabled);
    setDocumentCliConsent(result.draft.documentCliConsent);
    setUiLocale(result.draft.uiLocale);
    if (result.updatedFields.includes("mcpUrl")) {
      invalidatePing();
      setLocalError(null);
    }
    if (result.updatedFields.includes("webBaseUrl")) setWebError(null);
    if (result.updatedFields.includes("pollIntervalSeconds")) setPollError(null);
  }, [
    settings.status,
    readyMcpUrl,
    readyWebBaseUrl,
    readyPollInterval,
    readyRiskRadarEnabled,
    readyDocumentCliConsent,
    readyUiLocale,
  ]);

  if (settings.status === "loading") {
    return <Loading theme={theme} label="读取插件配置…" />;
  }
  if (settings.status === "error") {
    return (
      <View
        style={{
          borderWidth: 1,
          borderColor: theme.colors.statusDanger,
          borderRadius: 10,
          padding: 12,
          gap: 8,
          backgroundColor: theme.colors.surface1,
        }}
      >
        <Text translate={false} style={{ color: theme.colors.statusDanger, fontSize: 13 }}>
          {t("配置读取失败：{{error}}", { error: settings.error })}
        </Text>
        <Button label="重新读取" onPress={() => void settings.reload()} theme={theme} compact />
      </View>
    );
  }
  if (settings.status === "invalid") {
    return (
      <View
        style={{
          borderWidth: 1,
          borderColor: theme.colors.statusDanger,
          borderRadius: 10,
          padding: 12,
          gap: 8,
          backgroundColor: theme.colors.surface1,
        }}
      >
        <Text translate={false} style={{ color: theme.colors.statusDanger, fontSize: 13 }}>
          {t("配置数据无效：{{error}}", { error: settings.error })}
        </Text>
        <Button label="重置配置" onPress={() => void settings.reset()} theme={theme} compact />
      </View>
    );
  }

  function validate(value: string): string | null {
    if (!value) return t("请填写 MCP URL");
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return t("MCP URL 仅支持 http 或 https");
      }
    } catch {
      return t("MCP URL 格式不正确");
    }
    return null;
  }

  function validateWebBaseUrl(value: string): string | null {
    if (!value) return null;
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return t("网页地址仅支持 http 或 https");
      }
      if (parsed.search || parsed.hash) {
        return t("网页地址不能包含查询参数或锚点");
      }
    } catch {
      return t("网页地址格式不正确");
    }
    return null;
  }

  async function runPing(targetUrl: string): Promise<TestState> {
    const sequence = ++testSequenceRef.current;
    setTesting(true);
    try {
      const result = await ping({ url: targetUrl });
      const state = describeTest(result, t);
      if (sequence === testSequenceRef.current) setTestState(state);
      return state;
    } catch (error) {
      const state = { ok: false, message: errorMessage(error) };
      if (sequence === testSequenceRef.current) setTestState(state);
      return state;
    } finally {
      if (sequence === testSequenceRef.current) setTesting(false);
    }
  }

  function invalidatePing() {
    testSequenceRef.current += 1;
    setTesting(false);
    setTestState(null);
  }

  async function save() {
    if (!ready || saving) return;
    const nextUrl = url.trim();
    const nextWebBaseUrl = webBaseUrl.trim();
    const validation = validate(nextUrl);
    if (validation) {
      setLocalError(validation);
      return;
    }
    const webValidation = validateWebBaseUrl(nextWebBaseUrl);
    if (webValidation) {
      setWebError(webValidation);
      return;
    }
    const interval = Number(pollSeconds.trim());
    if (
      !Number.isInteger(interval) ||
      interval < 0 ||
      interval > 3600 ||
      (interval > 0 && interval < 15)
    ) {
      setPollError(t("轮询间隔需为 0 或 15-3600 的整数（0 表示关闭）"));
      return;
    }
    setPollError(null);
    setLocalError(null);
    setWebError(null);
    setSaveError(null);
    const nextVisible: VisibleSettingsValues = {
      mcpUrl: nextUrl,
      webBaseUrl: nextWebBaseUrl,
      pollIntervalSeconds: interval,
      riskRadarEnabled,
      documentCliConsent,
      uiLocale,
    };
    const changes = buildVisiblePatch({
      next: nextVisible,
      stored: storedRef.current,
      dirty: dirtyRef.current,
    });
    if (Object.keys(changes).length === 0) {
      dirtyRef.current.clear();
      toast.show(t("没有需要保存的更改"), { variant: "success" });
      return;
    }
    setSaving(true);
    try {
      const outcome = await savePatch({
        patch: changes,
        base: { revision: ready.revision, values: ready.values },
      });
      if (!outcome.ok || !outcome.values) {
        const message = outcome.error ?? t("保存失败，请重试");
        setSaveError(message);
        toast.error(message);
        return;
      }
      const parsed = autowonderSettingsSchema.safeParse(outcome.values);
      const savedVisible = parsed.success
        ? visibleSettingsValues(parsed.data)
        : nextVisible;
      storedRef.current = savedVisible;
      dirtyRef.current.clear();
      const nextDraft = draftFromVisible(savedVisible);
      setUrl(nextDraft.url);
      setWebBaseUrl(nextDraft.webBaseUrl);
      setPollSeconds(nextDraft.pollSeconds);
      setRiskRadarEnabled(nextDraft.riskRadarEnabled);
      setDocumentCliConsent(nextDraft.documentCliConsent);
      setUiLocale(nextDraft.uiLocale);
      toast.show(t("AutoWonder 设置已保存"), { variant: "success" });
      if (parsed.success) onSaved?.(parsed.data);
      void runPing(savedVisible.mcpUrl.trim());
    } catch (error) {
      const message = errorMessage(error);
      setSaveError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  async function testConnection() {
    if (testing) return;
    const nextUrl = url.trim();
    const validation = validate(nextUrl);
    if (validation) {
      setLocalError(validation);
      return;
    }
    setLocalError(null);
    setTestState(null);
    await runPing(nextUrl);
  }

  const savedUrl = ready?.values.mcpUrl.trim() ?? "";

  return (
    <View style={{ gap: 14 }}>
      {showHeader ? (
        <SectionHeader
          title="AutoWonder 连接"
          subtitle="配置 MCP 连接、网页地址、工单轮询、风险雷达、文档 CLI 和界面语言。"
          theme={theme}
        />
      ) : null}

      <SettingsGroup
        title="连接"
        theme={theme}
      >
        <LabeledField
          label="MCP URL"
          required
          hintIcon
          hint="从 AutoWonder 的 MCP 接入页复制完整地址。地址里通常包含个人访问 token，请勿分享；它只保存在这台 daemon 的插件配置中。"
          error={localError}
          theme={theme}
        >
          <View style={{ gap: 8 }}>
            <Input
              value={url}
              onChangeText={(value) => {
                dirtyRef.current.add("mcpUrl");
                setUrl(value);
                setLocalError(null);
                setSaveError(null);
                invalidatePing();
              }}
              placeholder="https://your-autowonder-host/api/mcp/.../"
              theme={theme}
              secureTextEntry={!reveal}
            />
            <Row gap={8}>
              <Button
                label={reveal ? "隐藏 URL" : "显示 URL"}
                theme={theme}
                compact
                icon={reveal ? "EyeOff" : "Eye"}
                onPress={() => setReveal((value) => !value)}
              />
              <Button
                label={testing ? "测试中…" : testState ? "重新测试" : "测试连接"}
                theme={theme}
                compact
                icon={testing ? undefined : "PlugZap"}
                disabled={testing || url.trim() === ""}
                onPress={() => void testConnection()}
              />
            </Row>
          </View>
        </LabeledField>

        <View
          style={{
            borderWidth: 1,
            borderColor: testState
              ? testState.ok
                ? theme.colors.statusSuccess
                : theme.colors.statusDanger
              : theme.colors.border,
            borderRadius: 8,
            backgroundColor: theme.colors.surface0,
            padding: 9,
            gap: 6,
          }}
        >
          <Row gap={7}>
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: testState
                  ? testState.ok
                    ? theme.colors.statusSuccess
                    : theme.colors.statusDanger
                  : savedUrl
                    ? theme.colors.statusSuccess
                    : theme.colors.foregroundMuted,
              }}
            />
            <Text
              translate={false}
              style={{
                flex: 1,
                color: testState
                  ? testState.ok
                    ? theme.colors.statusSuccess
                    : theme.colors.statusDanger
                  : theme.colors.foregroundMuted,
                fontSize: 12,
                lineHeight: 18,
              }}
            >
              {testing
                ? t("正在测试连接…")
                : testState
                  ? testState.message
                  : savedUrl
                    ? t("已保存连接，可随时测试当前地址。")
                    : t("尚未保存 MCP URL")}
            </Text>
            {testState && !testState.ok && !testing ? (
              <Button
                label="重试"
                theme={theme}
                compact
                onPress={() => void runPing(url.trim())}
              />
            ) : null}
          </Row>
          {savedUrl && testState?.ok && url.trim() !== savedUrl ? (
            <Text style={textStyle(theme, 10, true)}>{t("当前修改测试通过，保存后生效。")}</Text>
          ) : null}
        </View>
      </SettingsGroup>

      <SettingsGroup title="网页地址" theme={theme}>
        <LabeledField
          label="AutoWonder 网页地址（可选）"
          hintIcon
          error={webError}
          hint="用于工单详情的“在 AutoWonder 打开”按钮。留空时从 MCP URL 自动推导；内网或独立部署可填写网页根地址，例如 http://autowonder.example.com:7001。"
          theme={theme}
        >
          <Input
            value={webBaseUrl}
            onChangeText={(value) => {
              dirtyRef.current.add("webBaseUrl");
              setWebBaseUrl(value);
              setWebError(null);
              setSaveError(null);
            }}
            placeholder="http://autowonder.example.com:7001"
            theme={theme}
          />
        </LabeledField>
      </SettingsGroup>

      <SettingsGroup
        title="工单变化通知"
        description={t(
          "daemon 只读取我参与的工单（每个状态最多 100 条），发现新增、状态、指派或内容变化后，在左上角 AutoWonder 菜单右侧显示提示。更早的工单不在变化检查范围内，轮询只读，不会修改数据。",
        )}
        theme={theme}
      >
        <LabeledField
          label="轮询间隔（秒）"
          hintIcon
          error={pollError}
          hint="0 表示关闭，最低 15 秒；建议 30-300 秒。每轮并发检查我参与的 5 个状态，每个状态最多 100 条，间隔越短 MCP 压力越大。默认 60 秒。"
          theme={theme}
        >
          <Input
            value={pollSeconds}
            onChangeText={(value) => {
              dirtyRef.current.add("pollIntervalSeconds");
              setPollSeconds(value);
              setPollError(null);
              setSaveError(null);
            }}
            placeholder="60"
            theme={theme}
          />
        </LabeledField>
        <SettingsSwitch
          label={t("风险雷达")}
          hint={t("在工单看板顶部显示停滞、待决策、执行失败和计划未启动等风险统计。默认开启。")}
          value={riskRadarEnabled}
          onValueChange={(value) => {
            dirtyRef.current.add("riskRadarEnabled");
            setRiskRadarEnabled(value);
            setSaveError(null);
          }}
        />
      </SettingsGroup>

      <SettingsGroup title="文档与 CLI" theme={theme}>
        <Text style={{ ...textStyle(theme, 11, true), lineHeight: 17 }}>
          {t(
            "下载工单文档时，首次会通过 npx 下载并运行 autowonder CLI；关闭时插件不会自动安装任何软件。",
          )}
        </Text>
        <SettingsSwitch
          label={t("允许自动下载 AutoWonder CLI")}
          hint={t("下载工单文档时，首次会通过 npx 下载 autowonder CLI。关闭时插件不会自动安装任何软件。")}
          value={documentCliConsent}
          onValueChange={(value) => {
            dirtyRef.current.add("documentCliConsent");
            setDocumentCliConsent(value);
            setSaveError(null);
          }}
        />
      </SettingsGroup>

      <SettingsGroup title="界面" theme={theme}>
        <Row gap={6}>
          {(
            [
              ["auto", t("跟随 Paseo")],
              ["zh-CN", t("简体中文")],
              ["en", "English"],
            ] as const
          ).map(([value, label]) => (
            <Chip
              key={value}
              label={label}
              active={uiLocale === value}
              theme={theme}
              onPress={() => {
                dirtyRef.current.add("uiLocale");
                setUiLocale(value);
                setSaveError(null);
              }}
            />
          ))}
        </Row>
        <Text style={textStyle(theme, 11, true)}>
          {t("保存全部设置后立即生效，无需重新加载插件。")}
        </Text>
      </SettingsGroup>

      <SettingsGroup title="连接后可以做什么" theme={theme}>
        <Text translate={false} style={{ ...textStyle(theme, 12, true), lineHeight: 19 }}>
          {[
            "· 工单：按工作区浏览、筛选、查看正文与评论，执行流转、指派、评论、编辑、暂停/恢复、交付恢复与取消。",
            "· 数字员工：查看在线状态与版本，提交审核、发布、设置默认 SDLC、绑定仓库与能力。",
            "· 研发配置：管理 SDLC、流程步骤、小队、仓库与 Repo Map、能力/Skill/MCP、能力分类。",
            "· 7x24：管理定时任务与运行记录、执行器启动配置与启动命令。",
            "· 记忆：按组织/小队/数字员工搜索、读取、编辑与删除记忆。",
            "· 全部工具：内置工具清单与 JSON Schema 表单，任何新工具无需改插件即可调用。",
          ]
            .map((line) => t(line))
            .join("\n")}
        </Text>
        {compact ? (
          <Text translate={false} style={{ ...textStyle(theme, 11, true), lineHeight: 17 }}>
            {t("移动端只展示核心字段；复杂的 JSON 参数建议在桌面端或工具控制台中编辑。")}
          </Text>
        ) : null}
      </SettingsGroup>

      <Divider theme={theme} />

      <View style={{ gap: 8 }}>
        <Row gap={10}>
          <Button
            label={saving ? "保存中…" : "保存全部设置"}
            theme={theme}
            tone="primary"
            icon={saving ? undefined : "Save"}
            disabled={saving}
            onPress={() => void save()}
          />
          <Text style={{ ...textStyle(theme, 11, true), flexShrink: 1 }}>
            {t("保存 MCP URL、网页地址、轮询间隔、风险雷达和 CLI 授权。")}
          </Text>
        </Row>
        {saving ? (
          <Text style={textStyle(theme, 12, true)}>{t("正在写入配置…")}</Text>
        ) : null}
        {saveError ? (
          <Text style={{ color: theme.colors.statusDanger, fontSize: 12 }}>
            {saveError}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function AutoWonderSettingsScreen({ theme, layout, host }: PluginSurfaceProps) {
  const settings = useSettings(autowonderSettings);
  const preference =
    settings.status === "ready" ? preferenceFromSettings(settings.values) : "auto";
  return (
    <I18nProvider preference={preference}>
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
        contentContainerStyle={{ padding: layout.compact ? 16 : 24, paddingBottom: 40 }}
      >
        <SettingsPanel theme={theme} compact={layout.compact} hostId={host.id} />
      </ScrollView>
    </I18nProvider>
  );
}
