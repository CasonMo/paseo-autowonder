import assert from "node:assert/strict";
import test from "node:test";
import type { ToolDescriptor } from "../shared/contracts";
import {
  buildToolArguments,
  formValuesToArgs,
  initialFormState,
  isDestructive,
  maskEnvironmentVariables,
  maskValue,
  optionsFromSchema,
  rawToFormBackup,
  safeToolResult,
  validateArguments,
  type JsonSchema,
} from "../client/tooling/schema";

const schema: JsonSchema = {
  type: "object",
  required: ["name", "count"],
  properties: {
    name: { type: "string" },
    count: { type: "integer" },
    ratio: { type: "number" },
    enabled: { type: "boolean" },
    tags: { type: "array" },
    meta: { type: "object" },
    nullable: { type: ["string", "null"] },
    mode: { type: "string", enum: ["A", "B"] },
  },
};

test("form and raw JSON share required and type validation", () => {
  const formOk = buildToolArguments({
    schema,
    fields: { name: "demo", count: "3", ratio: "1.5", tags: "[1,2]", meta: '{"a":1}' },
    booleans: { enabled: true },
    rawMode: false,
    rawText: "",
  });
  assert.equal(formOk.ok, true);
  if (formOk.ok) {
    assert.deepEqual(formOk.args, {
      name: "demo",
      count: 3,
      ratio: 1.5,
      enabled: true,
      tags: [1, 2],
      meta: { a: 1 },
    });
  }

  const decimalInteger = buildToolArguments({
    schema,
    fields: { name: "demo", count: "1.5" },
    booleans: {},
    rawMode: false,
    rawText: "",
  });
  assert.equal(decimalInteger.ok, false);
  if (!decimalInteger.ok) assert.equal(decimalInteger.error.code, "notInteger");

  const missingRequired = buildToolArguments({
    schema,
    fields: { name: "demo" },
    booleans: {},
    rawMode: false,
    rawText: "",
  });
  assert.equal(missingRequired.ok, false);
  if (!missingRequired.ok) {
    assert.equal(missingRequired.error.code, "required");
    if (missingRequired.error.code === "required") {
      assert.equal(missingRequired.error.key, "count");
    }
  }

  const invalidFieldJson = buildToolArguments({
    schema,
    fields: { name: "demo", count: "1", tags: "[1," },
    booleans: {},
    rawMode: false,
    rawText: "",
  });
  assert.equal(invalidFieldJson.ok, false);
  if (!invalidFieldJson.ok && invalidFieldJson.error.code === "invalidFieldJson") {
    assert.equal(invalidFieldJson.error.key, "tags");
  } else {
    assert.fail("expected invalidFieldJson");
  }

  const wrongShape = buildToolArguments({
    schema,
    fields: { name: "demo", count: "1", tags: "{}" },
    booleans: {},
    rawMode: false,
    rawText: "",
  });
  assert.equal(wrongShape.ok, false);
  if (!wrongShape.ok) {
    assert.equal(wrongShape.error.code, "invalidType");
    if (wrongShape.error.code === "invalidType") {
      assert.equal(wrongShape.error.key, "tags");
      assert.equal(wrongShape.error.expected, "array");
    }
  }
});

test("raw JSON rejects decimals for integers and wrong types", () => {
  const decimal = validateArguments(schema, { name: "demo", count: 1.5 });
  assert.equal(decimal.ok, false);
  if (!decimal.ok) assert.equal(decimal.error.code, "notInteger");

  const stringInteger = validateArguments(schema, { name: "demo", count: "3" });
  assert.equal(stringInteger.ok, false);
  if (!stringInteger.ok) assert.equal(stringInteger.error.code, "invalidType");

  const arrayNotObject = buildToolArguments({
    schema,
    fields: {},
    booleans: {},
    rawMode: true,
    rawText: "[1,2]",
  });
  assert.equal(arrayNotObject.ok, false);
  if (!arrayNotObject.ok) assert.equal(arrayNotObject.error.code, "notObject");

  const invalidJson = buildToolArguments({
    schema,
    fields: {},
    booleans: {},
    rawMode: true,
    rawText: "{",
  });
  assert.equal(invalidJson.ok, false);
  if (!invalidJson.ok) assert.equal(invalidJson.error.code, "invalidJson");

  const rawMissing = buildToolArguments({
    schema,
    fields: {},
    booleans: {},
    rawMode: true,
    rawText: '{"name":"demo"}',
  });
  assert.equal(rawMissing.ok, false);
  if (!rawMissing.ok) assert.equal(rawMissing.error.code, "required");

  const nullable = validateArguments(schema, { name: "demo", count: 2, nullable: null });
  assert.equal(nullable.ok, true);
});

test("switching raw to form and back preserves extra keys and original types", () => {
  const raw = JSON.stringify({
    name: "demo",
    count: 2,
    nullable: null,
    enabled: false,
    extra: { keep: true },
  });
  const backup = rawToFormBackup(schema, raw);
  assert.ok(backup);
  if (!backup) return;
  assert.equal(backup.fields.name, "demo");
  assert.equal(backup.fields.count, "2");
  assert.equal(backup.booleans.enabled, false);
  assert.deepEqual(backup.extra, { extra: { keep: true } });

  const unchanged = formValuesToArgs({
    schema,
    fields: backup.fields,
    booleans: backup.booleans,
    original: backup,
  });
  assert.deepEqual(unchanged, JSON.parse(raw));

  const edited = formValuesToArgs({
    schema,
    fields: { ...backup.fields, name: "renamed", count: "" },
    booleans: backup.booleans,
    original: backup,
  });
  assert.equal(edited.name, "renamed");
  assert.equal("count" in edited, false);
  assert.deepEqual(edited.extra, { keep: true });
  assert.equal(edited.nullable, null);
});

test("invalid raw JSON cannot be switched into a lossy form state", () => {
  assert.equal(rawToFormBackup(schema, '{"name":'), null);
});

test("initial form state applies preset and defaults without leaking unknown preset keys", () => {
  const tool: ToolDescriptor = {
    name: "autowonder.demo",
    description: "",
    inputSchema: {
      ...schema,
      properties: {
        ...schema.properties,
        count: { type: "integer", default: 2 },
        enabled: { type: "boolean", default: true },
      },
    },
  };
  const initial = initialFormState(tool, { name: "prefill", ignored: "x" });
  assert.equal(initial.fields.name, "prefill");
  assert.equal(initial.fields.count, "2");
  assert.equal(initial.booleans.enabled, true);
  assert.equal(JSON.parse(initial.rawText).ignored, undefined);
  assert.deepEqual(initial.rawBackup.extra, {});
});

test("initial form state treats explicit null presets as values and keeps numeric prefills", () => {
  const nullableSchema: JsonSchema = {
    type: "object",
    properties: {
      enabled: { type: ["boolean", "null"], default: true },
      count: { type: ["integer", "null"], default: 5 },
      ratio: { type: ["number", "null"] },
    },
  };
  const tool: ToolDescriptor = {
    name: "autowonder.nullable_demo",
    description: "",
    inputSchema: { ...nullableSchema },
  };

  const explicitNull = initialFormState(tool, {
    enabled: null,
    count: null,
    ratio: null,
  });
  assert.equal(explicitNull.booleans.enabled, undefined);
  assert.equal(explicitNull.fields.count, "");
  assert.equal(explicitNull.fields.ratio, "");
  const submittedNull = buildToolArguments({
    schema: nullableSchema,
    fields: explicitNull.fields,
    booleans: explicitNull.booleans,
    rawMode: false,
    rawText: explicitNull.rawText,
    original: explicitNull.rawBackup,
  });
  assert.equal(submittedNull.ok, true);
  if (submittedNull.ok) {
    assert.equal(submittedNull.args.enabled, null);
    assert.equal(submittedNull.args.count, null);
    assert.equal(submittedNull.args.ratio, null);
  }

  const defaults = initialFormState(tool, {});
  assert.equal(defaults.booleans.enabled, true);
  assert.equal(defaults.fields.count, "5");

  const prefilled = initialFormState(tool, { count: 0, ratio: 1.25 });
  assert.equal(prefilled.booleans.enabled, true);
  assert.equal(prefilled.fields.count, "0");
  assert.equal(prefilled.fields.ratio, "1.25");
  const submittedPrefill = buildToolArguments({
    schema: nullableSchema,
    fields: prefilled.fields,
    booleans: prefilled.booleans,
    rawMode: false,
    rawText: prefilled.rawText,
    original: prefilled.rawBackup,
  });
  assert.equal(submittedPrefill.ok, true);
  if (submittedPrefill.ok) {
    assert.equal(submittedPrefill.args.enabled, true);
    assert.equal(submittedPrefill.args.count, 0);
    assert.equal(submittedPrefill.args.ratio, 1.25);
  }
});

test("sensitive tool results and environment variables are masked", () => {
  const masked = maskValue({ token: "secret", nested: { password: "p", apiKey: "k" } });
  assert.deepEqual(masked, {
    token: "••••••",
    nested: { password: "••••••", apiKey: "k" },
  });
  assert.deepEqual(
    maskEnvironmentVariables({
      environmentVariables: [{ name: "A", value: "secret" }, { name: "B" }],
    }),
    { environmentVariables: [{ name: "A", value: "••••••" }, { name: "B" }] },
  );
  const agent = safeToolResult("autowonder.get_agent", {
    environmentVariables: [{ name: "API_KEY", value: "secret" }],
  });
  assert.equal(agent.redacted, true);
  assert.deepEqual(agent.data, {
    environmentVariables: [{ name: "API_KEY", value: "••••••" }],
  });
  const token = safeToolResult("autowonder.get_executor_token", { token: "abc" });
  assert.equal(token.redacted, true);
  assert.deepEqual(token.data, { token: "••••••" });
  const normal = safeToolResult("autowonder.list_workitems", { items: [] });
  assert.equal(normal.redacted, false);
});

test("destructive tools and schema options are detected", () => {
  assert.equal(isDestructive("autowonder.delete_workitem"), true);
  assert.equal(isDestructive("autowonder.control_delivery"), true);
  assert.equal(isDestructive("autowonder.transition_scheduled_task"), true);
  assert.equal(isDestructive("autowonder.get_workitem"), false);
  assert.deepEqual(optionsFromSchema({ enum: ["A", "B"] }), [
    { value: "A", label: "A" },
    { value: "B", label: "B" },
  ]);
  assert.deepEqual(
    optionsFromSchema({ oneOf: [{ const: "X" }, { const: "Y" }] }),
    [
      { value: "X", label: "X" },
      { value: "Y", label: "Y" },
    ],
  );
});

test("unchanged nullable and non-boolean raw values survive form conversion", () => {
  const backup = rawToFormBackup(schema, JSON.stringify({ name: "demo", count: 1, enabled: "legacy" }));
  assert.ok(backup);
  if (!backup) return;
  assert.equal(backup.booleans.enabled, undefined);
  const args = formValuesToArgs({
    schema,
    fields: backup.fields,
    booleans: backup.booleans,
    original: backup,
  });
  assert.equal(args.enabled, "legacy");
});
