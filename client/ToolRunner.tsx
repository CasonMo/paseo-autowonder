import { useRpc } from "@getpaseo/plugin/client";
import { TextInput, useToast } from "@getpaseo/plugin/client/react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { Text } from "./Text";
import { callToolRpc, type ToolDescriptor } from "../shared/contracts";
import {
  Badge,
  Button,
  Card,
  Chip,
  Divider,
  JsonBlock,
  LabeledField,
  Row,
  SelectField,
  textStyle,
  type FieldOption,
} from "./components";
import {
  FIELD_HINTS,
  PRIMARY_FIELDS,
  STATIC_OPTIONS,
  TOOL_FIELD_OPTIONS,
  buildToolArguments,
  formValuesToArgs,
  humanToolName,
  initialFormState,
  isDestructive,
  normalizedType,
  optionsFromSchema,
  rawToFormBackup,
  safeToolResult,
  schemaOf,
  type JsonSchemaProperty,
  type RawFormBackup,
  type ToolArgumentError,
} from "./tooling/schema";
import {
  asNumber,
  asString,
  displayStatus,
  errorMessage,
  FIELD_LABELS,
  jsonPretty,
  listItems,
} from "./lib";
import { useI18n } from "./i18n";
import { WideModal } from "./WideModal";
import { awKey, optionsKey } from "./query";
import { useAwInvalidate, useAwScope } from "./scope";

interface CallState {
  ok: boolean;
  data: unknown;
  message?: string;
  redacted?: boolean;
}

function ToolDescriptionTip({
  description,
  theme,
}: {
  description: string;
  theme: PluginTheme;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const width = Math.min(440, Math.max(220, windowWidth - 120));
  const maxHeight = Math.min(320, Math.max(180, windowHeight - 220));
  return (
    <View
      style={{ position: "relative", zIndex: open ? 60 : 1 }}
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("查看工具说明")}
        accessibilityState={{ expanded: open }}
        hitSlop={10}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: open ? theme.colors.surface2 : "transparent",
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Icon name="CircleHelp" size={15} color={theme.colors.foregroundMuted} />
      </Pressable>
      {open ? (
        <View
          style={{
            position: "absolute",
            top: 36,
            left: 0,
            width,
            maxHeight,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface1,
            padding: 10,
            gap: 6,
            shadowColor: "#000000",
            shadowOpacity: 0.18,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 6 },
            elevation: 12,
            zIndex: 60,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text
              style={{
                flex: 1,
                color: theme.colors.foregroundMuted,
                fontSize: 10,
                fontWeight: "600",
              }}
            >
              {t("工具说明（MCP 原文）")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("关闭")}
              hitSlop={10}
              onPress={() => setOpen(false)}
              style={({ pressed }) => ({
                width: 32,
                height: 32,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Icon name="X" size={13} color={theme.colors.foregroundMuted} />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: Math.max(120, maxHeight - 44) }} nestedScrollEnabled>
            <Text
              selectable
              translate={false}
              style={{ color: theme.colors.foreground, fontSize: 11, lineHeight: 16 }}
            >
              {description}
            </Text>
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

export function ToolRunner({
  open,
  onClose,
  tool,
  preset,
  theme,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  tool: ToolDescriptor | null;
  preset?: Record<string, unknown>;
  theme: PluginTheme;
  onSuccess?: () => void;
}) {
  const { t } = useI18n();
  const call = useRpc(callToolRpc);
  const toast = useToast();
  const { scope } = useAwScope();
  const invalidate = useAwInvalidate();
  const [fields, setFields] = useState<Record<string, string>>({});
  const [booleans, setBooleans] = useState<Record<string, boolean | undefined>>({});
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState("{}");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CallState | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const runningRef = useRef(false);
  const runSequenceRef = useRef(0);
  const rawBackupRef = useRef<RawFormBackup | null>(null);

  const schema = tool ? schemaOf(tool) : {};
  const properties = schema.properties ?? {};
  const required = new Set(schema.required ?? []);
  const destructive = tool ? isDestructive(tool.name) : false;
  const collapsesFields = tool ? Boolean(PRIMARY_FIELDS[tool.name]) : false;
  const optionsExpanded = !collapsesFields || showAdvanced;
  const presetKey = JSON.stringify(preset ?? {});
  const relevantPreset = Object.fromEntries(
    Object.entries(preset ?? {}).filter(([key]) => key in properties),
  );
  const workspaceIdForOptions = asNumber(fields.workspaceId) ?? asNumber(preset?.workspaceId);

  const projectsQuery = useQuery({
    queryKey: awKey(scope, "projects"),
    queryFn: async () => {
      const response = await call({ name: "autowonder.list_projects", arguments: {} });
      if (response.isError) throw new Error(response.contentText ?? t("工作区加载失败"));
      return response.data;
    },
    enabled: open && optionsExpanded && "workspaceId" in properties,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const agentsQuery = useQuery({
    queryKey: optionsKey(scope, workspaceIdForOptions, "agents"),
    queryFn: async () => {
      const response = await call({
        name: "autowonder.list_agents",
        arguments: { workspaceId: workspaceIdForOptions, size: 100 },
      });
      if (response.isError) throw new Error(response.contentText ?? t("数字员工加载失败"));
      return response.data;
    },
    enabled:
      open &&
      optionsExpanded &&
      "assigneeRef" in properties &&
      (fields.assigneeType ?? "") === "AGENT" &&
      workspaceIdForOptions !== undefined,
    staleTime: 60 * 1000,
    retry: 1,
  });
  const sdlcsQuery = useQuery({
    queryKey: optionsKey(scope, workspaceIdForOptions, "sdlcs"),
    queryFn: async () => {
      const response = await call({
        name: "autowonder.list_sdlcs",
        arguments: { workspaceId: workspaceIdForOptions, size: 100 },
      });
      if (response.isError) throw new Error(response.contentText ?? t("SDLC 加载失败"));
      return response.data;
    },
    enabled:
      open && optionsExpanded && "sdlcId" in properties && workspaceIdForOptions !== undefined,
    staleTime: 60 * 1000,
    retry: 1,
  });
  const squadsQuery = useQuery({
    queryKey: optionsKey(scope, workspaceIdForOptions, "squads"),
    queryFn: async () => {
      const response = await call({
        name: "autowonder.list_squads",
        arguments: { workspaceId: workspaceIdForOptions, size: 100 },
      });
      if (response.isError) throw new Error(response.contentText ?? t("小队加载失败"));
      return response.data;
    },
    enabled:
      open && optionsExpanded && "squadId" in properties && workspaceIdForOptions !== undefined,
    staleTime: 60 * 1000,
    retry: 1,
  });

  function optionsForItems(data: unknown, prefix: "plain" | "hash"): FieldOption[] {
    return listItems(data).flatMap((item) => {
      const id = asNumber(item.id);
      if (id === undefined) return [];
      const name = asString(item.name);
      if (prefix === "plain") {
        return [{ value: String(id), label: name ? `${name} (${id})` : String(id) }];
      }
      return [{ value: String(id), label: name ? `${name} #${id}` : `#${id}` }];
    });
  }
  const projectOptions = optionsForItems(projectsQuery.data, "plain");
  const agentOptions = optionsForItems(agentsQuery.data, "hash");
  const sdlcOptions = optionsForItems(sdlcsQuery.data, "hash");
  const squadOptions = optionsForItems(squadsQuery.data, "hash");

  useEffect(() => {
    if (!open || !tool) return;
    runSequenceRef.current += 1;
    runningRef.current = false;
    const initial = initialFormState(tool, preset);
    setFields(initial.fields);
    setBooleans(initial.booleans);
    setRawText(initial.rawText);
    rawBackupRef.current = initial.rawBackup;
    setRawMode(false);
    setError(null);
    setResult(null);
    setConfirmed(false);
    setShowAdvanced(false);
    setRunning(false);
  }, [open, tool?.name, presetKey]);

  function mapArgumentError(argumentError: ToolArgumentError): string {
    if (argumentError.code === "invalidJson") return t("JSON 参数格式不正确");
    if (argumentError.code === "notObject") return t("JSON 参数必须是对象");
    if (argumentError.code === "notNumber") {
      return t("{{key}} 需要填写数字", { key: argumentError.key });
    }
    if (argumentError.code === "notInteger") {
      return t("{{key}} 需要填写整数", { key: argumentError.key });
    }
    if (argumentError.code === "invalidFieldJson") {
      return t("{{key}} 需要填写合法 JSON", { key: argumentError.key });
    }
    if (argumentError.code === "invalidType") {
      const expected =
        argumentError.expected === "integer"
          ? t("整数")
          : argumentError.expected === "number"
            ? t("数字")
            : argumentError.expected === "boolean"
              ? t("布尔值")
              : argumentError.expected === "array"
                ? t("数组")
                : argumentError.expected === "object"
                  ? t("对象")
                  : t("文本");
      return t("{{key}} 需要填写{{type}}", { key: argumentError.key, type: expected });
    }
    return t("缺少必填字段：{{key}}", { key: argumentError.key });
  }

  function switchToRaw() {
    if (rawMode) return;
    const nextArgs = formValuesToArgs({
      schema,
      fields,
      booleans,
      original: rawBackupRef.current,
    });
    const nextRaw = jsonPretty(nextArgs);
    setRawText(nextRaw);
    rawBackupRef.current = null;
    setRawMode(true);
    setConfirmed(false);
    setError(null);
  }

  function switchToForm() {
    if (!rawMode) return;
    const backup = rawToFormBackup(schema, rawText);
    if (!backup) {
      setError(t("JSON 参数格式不正确"));
      return;
    }
    rawBackupRef.current = backup;
    setFields(backup.fields);
    setBooleans(backup.booleans);
    setRawMode(false);
    setConfirmed(false);
    setError(null);
  }

  async function run() {
    if (!tool || runningRef.current) return;
    const built = buildToolArguments({
      schema,
      fields,
      booleans,
      rawMode,
      rawText,
      original: rawBackupRef.current,
    });
    if (!built.ok) {
      setError(mapArgumentError(built.error));
      return;
    }
    if (destructive && !confirmed) {
      setError(t("这是删除/取消类操作，请先勾选确认。"));
      return;
    }
    setConfirmed(false);
    const sequence = runSequenceRef.current;
    runningRef.current = true;
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const response = await call({ name: tool.name, arguments: built.args });
      if (sequence !== runSequenceRef.current) return;
      const safe = safeToolResult(tool.name, response.data);
      setResult({
        ok: !response.isError,
        data: safe.data,
        message: response.isError ? response.contentText ?? t("工具返回错误") : undefined,
        redacted: safe.redacted,
      });
      if (response.isError) {
        toast.error(
          response.contentText ?? t("{{tool}} 执行失败", { tool: humanToolName(tool.name) }),
        );
      } else {
        toast.show(t("{{tool}} 执行成功", { tool: humanToolName(tool.name) }), {
          variant: "success",
        });
        const invalidateWorkspaceId =
          asNumber(built.args.workspaceId) ??
          asNumber(preset?.workspaceId) ??
          workspaceIdForOptions;
        if (invalidateWorkspaceId !== undefined) {
          void invalidate(invalidateWorkspaceId);
        } else {
          void invalidate();
        }
        onSuccess?.();
      }
    } catch (runError) {
      if (sequence !== runSequenceRef.current) return;
      setResult({ ok: false, data: null, message: errorMessage(runError) });
      toast.error(errorMessage(runError));
    } finally {
      if (sequence === runSequenceRef.current) {
        runningRef.current = false;
        setRunning(false);
      }
    }
  }

  function optionsForField(
    key: string,
    property: JsonSchemaProperty,
  ): FieldOption[] | undefined {
    const fromSchema = optionsFromSchema(property);
    if (fromSchema) {
      return fromSchema.map((option) => ({ ...option, label: t(option.label) }));
    }
    const toolOptions = tool ? TOOL_FIELD_OPTIONS[tool.name]?.[key] : undefined;
    if (toolOptions) {
      return toolOptions.map((option) => ({ ...option, label: t(option.label) }));
    }
    if (key === "workspaceId") {
      return projectOptions.length > 0 ? projectOptions : undefined;
    }
    if (key === "assigneeRef") {
      if ((fields.assigneeType ?? "") !== "AGENT" || agentOptions.length === 0) {
        return undefined;
      }
      return agentOptions;
    }
    if (key === "sdlcId") {
      return sdlcOptions.length > 0
        ? [{ value: "", label: t("不指定") }, ...sdlcOptions]
        : undefined;
    }
    if (key === "squadId") {
      return squadOptions.length > 0
        ? [{ value: "", label: t("不指定") }, ...squadOptions]
        : undefined;
    }
    return STATIC_OPTIONS[key]?.map((option) => ({ ...option, label: t(option.label) }));
  }

  if (!tool) return null;

  const fieldEntries = Object.entries(properties);
  const primaryKeys = PRIMARY_FIELDS[tool.name];
  const primaryEntries = primaryKeys
    ? fieldEntries.filter(([key]) => primaryKeys.includes(key))
    : fieldEntries;
  const visiblePrimary = primaryEntries.length > 0 ? primaryEntries : fieldEntries;
  const advancedEntries =
    primaryKeys && primaryEntries.length > 0
      ? fieldEntries.filter(([key]) => !primaryKeys.includes(key))
      : [];
  const missingAdvancedRequired = advancedEntries.filter(([key]) => {
    if ((fields[key] ?? "").trim() !== "") return false;
    if (required.has(key)) return true;
    return key === "assigneeRef" && (fields.assigneeType ?? "") === "AGENT";
  }).length;

  function renderField(key: string, property: JsonSchemaProperty) {
    const fieldRequired =
      required.has(key) || (key === "assigneeRef" && (fields.assigneeType ?? "") === "AGENT");
    const fieldOptions = optionsForField(key, property);
    const options = fieldOptions
      ? fieldRequired
        ? fieldOptions.filter((option) => option.value !== "")
        : fieldOptions.some((option) => option.value === "")
          ? fieldOptions
          : [{ value: "", label: t("不指定") }, ...fieldOptions]
      : undefined;
    return (
      <SchemaField
        key={key}
        name={key}
        property={property}
        required={fieldRequired}
        text={fields[key] ?? ""}
        booleanValue={booleans[key]}
        options={options}
        theme={theme}
        onChangeText={(value) => {
          setFields((current) => {
            const next = { ...current, [key]: value };
            if (key === "assigneeType" && value !== "AGENT") next.assigneeRef = "";
            if (key === "workspaceId") {
              next.assigneeRef = "";
              next.sdlcId = "";
              next.squadId = "";
            }
            return next;
          });
          setConfirmed(false);
          setError(null);
        }}
        onChangeBoolean={(value) => {
          setBooleans((current) => ({ ...current, [key]: value }));
          setConfirmed(false);
          setError(null);
        }}
      />
    );
  }

  return (
    <WideModal title={humanToolName(tool.name)} open={open} onClose={onClose} theme={theme}>
      <View style={{ gap: 14 }}>
        <View style={{ gap: 5, position: "relative", zIndex: 20 }}>
          <Row gap={6}>
            <Badge label="MCP 工具" theme={theme} tone="accent" />
            {destructive ? <Badge label="需谨慎" theme={theme} tone="danger" /> : null}
            {tool.description ? (
              <ToolDescriptionTip description={tool.description} theme={theme} />
            ) : null}
          </Row>
        </View>

        <Row gap={6}>
          <Chip
            label="表单"
            active={!rawMode}
            theme={theme}
            onPress={() => {
              if (rawMode) switchToForm();
            }}
          />
          <Chip
            label="JSON"
            active={rawMode}
            theme={theme}
            onPress={() => {
              if (!rawMode) switchToRaw();
            }}
          />
          {Object.keys(relevantPreset).length > 0 ? (
            <Text translate={false} style={textStyle(theme, 11, true)}>
              {t("已预填 {{count}} 个参数", {
                count: Object.keys(relevantPreset).length,
              })}
            </Text>
          ) : null}
        </Row>

        <Divider theme={theme} />

        {rawMode ? (
          <LabeledField label="arguments" hint={t("完整 JSON 对象，适合复杂嵌套参数。")} theme={theme}>
            <JSONTextInput
              value={rawText}
              onChangeText={(value) => {
                setRawText(value);
                rawBackupRef.current = null;
                setConfirmed(false);
                setError(null);
              }}
              theme={theme}
            />
          </LabeledField>
        ) : (
          <View style={{ gap: 14 }}>
            {fieldEntries.length === 0 ? (
              <Text style={textStyle(theme, 12, true)}>{t("此工具不需要参数。")}</Text>
            ) : (
              <>
                {visiblePrimary.map(([key, property]) => renderField(key, property))}
                {advancedEntries.length > 0 ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: showAdvanced }}
                      onPress={() => setShowAdvanced((current) => !current)}
                      style={({ pressed }) => ({
                        minHeight: 40,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        paddingHorizontal: 10,
                        paddingVertical: 9,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface1,
                        opacity: pressed ? 0.8 : 1,
                      })}
                    >
                      <Text
                        translate={false}
                        style={{ flex: 1, color: theme.colors.foreground, fontSize: 12 }}
                      >
                        {showAdvanced
                          ? t("收起更多参数")
                          : t("展开更多参数（{{count}}）", {
                              count: advancedEntries.length,
                            })}
                      </Text>
                      {!showAdvanced && missingAdvancedRequired > 0 ? (
                        <Text
                          translate={false}
                          style={{ color: theme.colors.statusWarning, fontSize: 11 }}
                        >
                          {t("含 {{count}} 个未填必填项", {
                            count: missingAdvancedRequired,
                          })}
                        </Text>
                      ) : null}
                      <Icon
                        name={showAdvanced ? "ChevronUp" : "ChevronDown"}
                        size={14}
                        color={theme.colors.foregroundMuted}
                      />
                    </Pressable>
                    {showAdvanced
                      ? advancedEntries.map(([key, property]) => renderField(key, property))
                      : null}
                  </>
                ) : null}
              </>
            )}
          </View>
        )}

        {destructive ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={t("我确认执行这个删除/取消类操作")}
            accessibilityState={{ checked: confirmed }}
            onPress={() => {
              setConfirmed((value) => !value);
              setError(null);
            }}
            style={{
              minHeight: 44,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              padding: 10,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: confirmed ? theme.colors.statusDanger : theme.colors.border,
              backgroundColor: theme.colors.surface0,
            }}
          >
            <View
              style={{
                width: 18,
                height: 18,
                borderRadius: 4,
                borderWidth: 1,
                borderColor: theme.colors.statusDanger,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {confirmed ? <Icon name="Check" size={12} color={theme.colors.statusDanger} /> : null}
            </View>
            <Text
              translate={false}
              style={{ color: theme.colors.statusDanger, fontSize: 12, flex: 1 }}
            >
              {t("我确认执行这个删除/取消类操作")}
            </Text>
          </Pressable>
        ) : null}

        {error ? <Text style={{ color: theme.colors.statusDanger, fontSize: 12 }}>{error}</Text> : null}

        <Row gap={8}>
          <Button
            label={running ? "执行中…" : "执行"}
            tone="primary"
            theme={theme}
            icon={running ? undefined : "Play"}
            disabled={running}
            onPress={() => void run()}
          />
          <Button label="关闭" theme={theme} icon="X" onPress={onClose} />
        </Row>

        {result ? (
          <Card
            theme={theme}
            style={{
              borderColor: result.ok ? theme.colors.statusSuccess : theme.colors.statusDanger,
            }}
          >
            <Text
              translate={false}
              style={{
                color: result.ok ? theme.colors.statusSuccess : theme.colors.statusDanger,
                fontSize: 12,
              }}
            >
              {result.ok ? t("执行成功") : result.message ?? t("执行失败")}
            </Text>
            {result.redacted ? (
              <Text style={{ color: theme.colors.statusWarning, fontSize: 11 }}>
                {t("敏感字段已打码；如需 token，请在 AutoWonder 对应页面查看。")}
              </Text>
            ) : null}
            <JsonBlock value={result.data} theme={theme} maxHeight={280} />
          </Card>
        ) : null}
      </View>
    </WideModal>
  );
}

function JSONTextInput({
  value,
  onChangeText,
  theme,
}: {
  value: string;
  onChangeText: (value: string) => void;
  theme: PluginTheme;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      multiline
      autoCapitalize="none"
      autoCorrect={false}
      placeholder="{}"
      placeholderTextColor={theme.colors.foregroundMuted}
      style={{
        color: theme.colors.foreground,
        backgroundColor: theme.colors.surface0,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 8,
        padding: 10,
        minHeight: 220,
        fontSize: 12,
        textAlignVertical: "top",
      }}
    />
  );
}

function SchemaField({
  name,
  property,
  required,
  text,
  booleanValue,
  options,
  theme,
  onChangeText,
  onChangeBoolean,
}: {
  name: string;
  property: JsonSchemaProperty;
  required: boolean;
  text: string;
  booleanValue: boolean | undefined;
  options?: FieldOption[];
  theme: PluginTheme;
  onChangeText: (value: string) => void;
  onChangeBoolean: (value: boolean | undefined) => void;
}) {
  const { t } = useI18n();
  const type = normalizedType(property);
  const description = property.description;
  const hasHintOverride = Object.prototype.hasOwnProperty.call(FIELD_HINTS, name);
  const hint = hasHintOverride
    ? FIELD_HINTS[name] || undefined
    : description
      ? `${description}${!required ? t("（可选，留空表示不传）") : ""}`
      : !required
        ? t("可选，留空表示不传")
        : undefined;
  const multiline =
    type === "array" ||
    type === "object" ||
    property.format === "textarea" ||
    /md$|content|description|instruction|prompt|body|json|checklist|policy|background|responsibilit/i.test(
      name,
    );

  if (type === "boolean") {
    return (
      <LabeledField
        label={FIELD_LABELS[name] ?? name}
        hint={hint}
        hintIcon
        theme={theme}
        required={required}
      >
        <Row gap={6}>
          <Chip
            label="不设置"
            active={booleanValue === undefined}
            theme={theme}
            onPress={() => onChangeBoolean(undefined)}
          />
          <Chip label="是" active={booleanValue === true} theme={theme} onPress={() => onChangeBoolean(true)} />
          <Chip
            label="否"
            active={booleanValue === false}
            theme={theme}
            onPress={() => onChangeBoolean(false)}
          />
        </Row>
      </LabeledField>
    );
  }

  if (options && options.length > 0) {
    return (
      <LabeledField
        label={FIELD_LABELS[name] ?? name}
        hint={hint}
        hintIcon
        theme={theme}
        required={required}
      >
        <SelectField value={text} options={options} onChange={onChangeText} theme={theme} />
      </LabeledField>
    );
  }

  return (
    <LabeledField
      label={FIELD_LABELS[name] ?? name}
      hint={hint}
      hintIcon
      theme={theme}
      required={required}
    >
      <TextInput
        value={text}
        onChangeText={onChangeText}
        multiline={multiline}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={
          type === "integer" || type === "number"
            ? t("数字")
            : type === "array"
              ? "[1, 2]"
              : type === "object"
                ? "{}"
                : undefined
        }
        placeholderTextColor={theme.colors.foregroundMuted}
        keyboardType={type === "integer" || type === "number" ? "numeric" : "default"}
        style={{
          color: theme.colors.foreground,
          backgroundColor: theme.colors.surface0,
          borderWidth: 1,
          borderColor: theme.colors.border,
          borderRadius: 8,
          paddingHorizontal: 10,
          paddingVertical: 9,
          fontSize: 12,
          minHeight: multiline ? (name === "contentMd" ? 180 : 100) : undefined,
          textAlignVertical: multiline ? "top" : "center",
        }}
      />
    </LabeledField>
  );
}
