import type { ToolDescriptor } from "../../shared/contracts";
import { displayStatus, jsonPretty } from "../lib";

export interface JsonSchemaProperty {
  type?: string | string[];
  description?: string;
  enum?: unknown[];
  default?: unknown;
  format?: string;
  items?: JsonSchemaProperty;
  minimum?: number;
  maximum?: number;
  oneOf?: JsonSchemaProperty[];
  anyOf?: JsonSchemaProperty[];
  const?: unknown;
}

export interface JsonSchema {
  type?: string | string[];
  properties?: Record<string, JsonSchemaProperty>;
  required?: string[];
}

export interface FieldOption {
  label: string;
  value: string;
}

export const PRIMARY_FIELDS: Record<string, string[]> = {
  "autowonder.create_workitem": ["workType", "title", "contentMd"],
};

export const STATIC_OPTIONS: Record<string, FieldOption[]> = {
  workType: [
    { value: "REQ", label: "需求" },
    { value: "BUG", label: "缺陷" },
    { value: "TASK", label: "任务" },
  ],
  priority: [
    { value: "", label: "不指定（默认 2）" },
    { value: "1", label: "紧急" },
    { value: "2", label: "高" },
    { value: "3", label: "中" },
    { value: "4", label: "低" },
  ],
  assigneeType: [
    { value: "", label: "不指定" },
    { value: "HUMAN", label: "真人" },
    { value: "AGENT", label: "数字员工" },
  ],
  statusCategory: [
    { value: "NEW", label: "待处理" },
    { value: "IN_PROGRESS", label: "进行中" },
    { value: "PENDING_DECISION", label: "待决策" },
    { value: "DONE", label: "已完成" },
    { value: "CANCELED", label: "已取消" },
  ],
  permLevel: [
    { value: "READ", label: "只读" },
    { value: "WRITE", label: "读写" },
    { value: "ADMIN", label: "管理员" },
  ],
};

const SKILL_PACKAGE_TYPE_OPTIONS: FieldOption[] = [
  { value: "SKILL", label: "技能" },
  { value: "PLUGIN", label: "插件" },
  { value: "HOOK", label: "钩子" },
];

export const TOOL_FIELD_OPTIONS: Record<string, Record<string, FieldOption[]>> = {
  "autowonder.create_repo_relation": {
    relationType: [
      { value: "DEPENDS_ON", label: "依赖" },
      { value: "PROVIDES_API_TO", label: "提供 API" },
    ],
  },
  "autowonder.inspect_skill_package": { type: SKILL_PACKAGE_TYPE_OPTIONS },
  "autowonder.upload_skill_package": { type: SKILL_PACKAGE_TYPE_OPTIONS },
  "autowonder.create_skill_from_package": { type: SKILL_PACKAGE_TYPE_OPTIONS },
  "autowonder.update_skill_package": { type: SKILL_PACKAGE_TYPE_OPTIONS },
};

export const TOKEN_RESULT_TOOLS = new Set([
  "autowonder.get_executor_token",
  "autowonder.workitem_cli_download_token",
  "autowonder.workitem_cli_upload_token",
]);
export const ENV_RESULT_TOOLS = new Set(["autowonder.get_agent", "autowonder.get_agent_version"]);

export const FIELD_HINTS: Record<string, string> = {
  workspaceId: "",
  workType: "",
  priority: "",
  assigneeType: "",
  assigneeRef: "数字员工请选择；真人请填写用户 ID。",
  sdlcId: "",
  squadId: "",
  title: "",
  contentMd: "支持 Markdown；建议写清背景、目标、边界和验收标准。",
  scheduledStartAt: "ISO-8601 时间，例如 2026-08-27T10:00:00Z。",
};

export function maskValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskValue);
  if (typeof value !== "object" || value === null) return value;
  const record = value as Record<string, unknown>;
  const next: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(record)) {
    if (/token|secret|password/i.test(key)) {
      next[key] = "••••••";
    } else {
      next[key] = maskValue(item);
    }
  }
  return next;
}

export function maskEnvironmentVariables(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskEnvironmentVariables);
  if (typeof value !== "object" || value === null) return value;
  const record = value as Record<string, unknown>;
  const next: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(record)) {
    if (key === "environmentVariables" && Array.isArray(item)) {
      next[key] = item.map((entry) => {
        if (typeof entry !== "object" || entry === null) return entry;
        const env = entry as Record<string, unknown>;
        return "value" in env ? { ...env, value: "••••••" } : env;
      });
    } else {
      next[key] = maskEnvironmentVariables(item);
    }
  }
  return next;
}

export function safeToolResult(
  toolName: string,
  data: unknown,
): { data: unknown; redacted: boolean } {
  if (TOKEN_RESULT_TOOLS.has(toolName)) {
    return { data: maskValue(data), redacted: true };
  }
  if (ENV_RESULT_TOOLS.has(toolName)) {
    return { data: maskEnvironmentVariables(data), redacted: true };
  }
  return { data, redacted: false };
}

export function optionsFromSchema(property: JsonSchemaProperty): FieldOption[] | undefined {
  if (Array.isArray(property.enum) && property.enum.length > 0) {
    return property.enum.map((value) => ({
      value: String(value),
      label: displayStatus(String(value)),
    }));
  }
  const variants = property.oneOf ?? property.anyOf;
  if (!variants || variants.length === 0) return undefined;
  const options = variants
    .map((variant) => variant.const ?? (variant.enum?.length === 1 ? variant.enum[0] : undefined))
    .filter((value): value is string | number | boolean => value !== undefined)
    .map((value) => ({ value: String(value), label: displayStatus(String(value)) }));
  return options.length > 0 ? options : undefined;
}

export function schemaOf(tool: ToolDescriptor): JsonSchema {
  return (tool.inputSchema ?? {}) as JsonSchema;
}

export function normalizedType(property: JsonSchemaProperty): string {
  if (Array.isArray(property.type)) {
    return property.type.find((type) => type !== "null") ?? "string";
  }
  return property.type ?? "string";
}

export function textOf(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

export function isDestructive(toolName: string): boolean {
  return (
    /(^|\.)(delete|remove|unbind|archive|cancel|close)_/.test(toolName) ||
    /control_delivery$/.test(toolName) ||
    /transition_scheduled_task$/.test(toolName)
  );
}

export function humanToolName(name: string): string {
  return name.replace(/^autowonder\./, "");
}

export type ToolArgumentError =
  | { code: "invalidJson" }
  | { code: "notObject" }
  | { code: "notNumber"; key: string }
  | { code: "notInteger"; key: string }
  | { code: "invalidFieldJson"; key: string }
  | { code: "invalidType"; key: string; expected: string }
  | { code: "required"; key: string };

export type ToolArgumentResult =
  | { ok: true; args: Record<string, unknown> }
  | { ok: false; error: ToolArgumentError };

export function parseRawArguments(rawText: string): ToolArgumentResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: { code: "invalidJson" } };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: { code: "notObject" } };
  }
  return { ok: true, args: parsed as Record<string, unknown> };
}

export interface RawFormBackup {
  args: Record<string, unknown>;
  fields: Record<string, string>;
  booleans: Record<string, boolean | undefined>;
  extra: Record<string, unknown>;
}

export function rawToFormBackup(schema: JsonSchema, rawText: string): RawFormBackup | null {
  const parsed = parseRawArguments(rawText);
  if (!parsed.ok) return null;
  const fields: Record<string, string> = {};
  const booleans: Record<string, boolean | undefined> = {};
  const properties = schema.properties ?? {};
  for (const [key, property] of Object.entries(properties)) {
    const value = parsed.args[key];
    const type = normalizedType(property);
    if (type === "boolean") {
      booleans[key] = typeof value === "boolean" ? value : undefined;
    } else {
      fields[key] = textOf(value);
    }
  }
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed.args)) {
    if (!(key in properties)) extra[key] = value;
  }
  return { args: parsed.args, fields, booleans, extra };
}

function allowsNull(property: JsonSchemaProperty): boolean {
  return Array.isArray(property.type) && property.type.includes("null");
}

function matchesType(property: JsonSchemaProperty, value: unknown): boolean {
  const type = normalizedType(property);
  if (type === "integer") return typeof value === "number" && Number.isInteger(value);
  if (type === "number") return typeof value === "number" && Number.isFinite(value);
  if (type === "boolean") return typeof value === "boolean";
  if (type === "array") return Array.isArray(value);
  if (type === "object")
    return typeof value === "object" && value !== null && !Array.isArray(value);
  return typeof value === "string";
}

export function validateArguments(
  schema: JsonSchema,
  args: Record<string, unknown>,
): ToolArgumentResult {
  const properties = schema.properties ?? {};
  const requiredKeys = new Set(schema.required ?? []);
  for (const [key, property] of Object.entries(properties)) {
    const value = args[key];
    if (value === undefined) {
      if (requiredKeys.has(key)) return { ok: false, error: { code: "required", key } };
      continue;
    }
    if (value === null && allowsNull(property)) continue;
    const type = normalizedType(property);
    if (type === "integer" && typeof value === "number" && !Number.isInteger(value)) {
      return { ok: false, error: { code: "notInteger", key } };
    }
    if (type === "number" && typeof value !== "number") {
      return { ok: false, error: { code: "notNumber", key } };
    }
    if (!matchesType(property, value)) {
      return {
        ok: false,
        error: { code: "invalidType", key, expected: type },
      };
    }
  }
  for (const key of requiredKeys) {
    if (args[key] === undefined) return { ok: false, error: { code: "required", key } };
  }
  return { ok: true, args };
}

export function validateFormSyntax(
  schema: JsonSchema,
  fields: Record<string, string>,
): ToolArgumentError | null {
  for (const [key, property] of Object.entries(schema.properties ?? {})) {
    const type = normalizedType(property);
    if (type === "boolean") continue;
    const text = (fields[key] ?? "").trim();
    if (text === "") continue;
    if (type === "integer") {
      const value = Number(text);
      if (!Number.isFinite(value)) return { code: "notNumber", key };
      if (!Number.isInteger(value)) return { code: "notInteger", key };
      continue;
    }
    if (type === "number") {
      if (!Number.isFinite(Number(text))) return { code: "notNumber", key };
      continue;
    }
    if (type === "array" || type === "object") {
      try {
        JSON.parse(text);
      } catch {
        return { code: "invalidFieldJson", key };
      }
    }
  }
  return null;
}

/** Converts form state to an argument object, preserving raw-only values when untouched. */
export function formValuesToArgs(input: {
  schema: JsonSchema;
  fields: Record<string, string>;
  booleans: Record<string, boolean | undefined>;
  original?: RawFormBackup | null;
}): Record<string, unknown> {
  const { schema, fields, booleans, original } = input;
  const args: Record<string, unknown> = { ...(original?.extra ?? {}) };
  for (const [key, property] of Object.entries(schema.properties ?? {})) {
    const type = normalizedType(property);
    if (type === "boolean") {
      const value = booleans[key];
      if (value === undefined) {
        if (
          original !== undefined &&
          original !== null &&
          key in original.args &&
          original.booleans[key] === undefined
        ) {
          args[key] = original.args[key];
        }
        continue;
      }
      const unchanged =
        original !== undefined &&
        original !== null &&
        key in original.args &&
        original.booleans[key] === value;
      args[key] = unchanged ? original.args[key] : value;
      continue;
    }
    const text = (fields[key] ?? "").trim();
    const unchanged =
      original !== undefined &&
      original !== null &&
      key in original.args &&
      (original.fields[key] ?? "").trim() === text;
    if (unchanged) {
      args[key] = original.args[key];
      continue;
    }
    if (text === "") continue;
    if (type === "integer") {
      const value = Number(text);
      args[key] = Number.isFinite(value) && Number.isInteger(value) ? value : text;
      continue;
    }
    if (type === "number") {
      const value = Number(text);
      args[key] = Number.isFinite(value) ? value : text;
      continue;
    }
    if (type === "array" || type === "object") {
      try {
        args[key] = JSON.parse(text);
      } catch {
        args[key] = text;
      }
      continue;
    }
    args[key] = text;
  }
  return args;
}

export function buildToolArguments(input: {
  schema: JsonSchema;
  fields: Record<string, string>;
  booleans: Record<string, boolean | undefined>;
  rawMode: boolean;
  rawText: string;
  original?: RawFormBackup | null;
}): ToolArgumentResult {
  if (input.rawMode) {
    const parsed = parseRawArguments(input.rawText);
    if (!parsed.ok) return parsed;
    return validateArguments(input.schema, parsed.args);
  }
  const syntaxError = validateFormSyntax(input.schema, input.fields);
  if (syntaxError) return { ok: false, error: syntaxError };
  const args = formValuesToArgs({
    schema: input.schema,
    fields: input.fields,
    booleans: input.booleans,
    original: input.original,
  });
  return validateArguments(input.schema, args);
}

export function initialFormState(
  tool: ToolDescriptor,
  preset: Record<string, unknown> | undefined,
): {
  fields: Record<string, string>;
  booleans: Record<string, boolean | undefined>;
  rawText: string;
  rawBackup: RawFormBackup;
} {
  const schema = schemaOf(tool);
  const presetForTool = Object.fromEntries(
    Object.entries(preset ?? {}).filter(([key]) => key in (schema.properties ?? {})),
  );
  const fields: Record<string, string> = {};
  const booleans: Record<string, boolean | undefined> = {};
  for (const [key, property] of Object.entries(schema.properties ?? {})) {
    const hasPreset = Object.prototype.hasOwnProperty.call(presetForTool, key);
    const value = hasPreset ? presetForTool[key] : property.default;
    const type = normalizedType(property);
    if (type === "boolean") {
      booleans[key] = typeof value === "boolean" ? value : undefined;
    } else {
      fields[key] = textOf(value);
    }
  }
  const rawText = jsonPretty(presetForTool);
  return {
    fields,
    booleans,
    rawText,
    rawBackup: { args: presetForTool, fields, booleans, extra: {} },
  };
}
