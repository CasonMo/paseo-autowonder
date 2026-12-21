import assert from "node:assert/strict";
import test from "node:test";
import {
  enqueueSettingsPatch,
  flushNavigationMemory,
  MAX_SETTINGS_WRITE_ATTEMPTS,
  pendingNavigationEntry,
  queueNavigationMemory,
  resetSettingsSyncForTests,
  whenHostSettingsIdle,
  type SettingsTransport,
} from "../client/settings-sync";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

class FakeSettingsHost implements SettingsTransport {
  revision: string;
  values: Record<string, unknown>;
  writes: Record<string, unknown>[] = [];
  writeCalls = 0;
  reads = 0;
  onWrite?: (call: number) => Promise<void> | void;
  private counter = 0;

  constructor(values: Record<string, unknown>, revision = "rev-0") {
    this.values = clone(values);
    this.revision = revision;
  }

  async read() {
    this.reads += 1;
    return {
      status: "ready" as const,
      revision: this.revision,
      values: clone(this.values),
    };
  }

  async write(input: { revision: string; values: Record<string, unknown> }) {
    const call = ++this.writeCalls;
    if (this.onWrite) await this.onWrite(call);
    if (input.revision !== this.revision) {
      return { status: "conflict" as const, error: "conflict" };
    }
    this.revision = `rev-${++this.counter}`;
    this.values = clone(input.values);
    this.writes.push(clone(input.values));
    return {
      status: "saved" as const,
      revision: this.revision,
      values: clone(this.values),
    };
  }

  external(mutate: (values: Record<string, unknown>) => void) {
    const next = clone(this.values);
    mutate(next);
    this.values = next;
    this.revision = `ext-${++this.counter}`;
  }
}

const connectionKey = "opaque-connection-a";
const otherConnectionKey = "opaque-connection-b";
const mcpUrl = "https://example.test/api/mcp/<token>/";

test("explicit navigation selection is not skipped by a stale cached base", async () => {
  resetSettingsSyncForTests();
  const hostId = "host-stale-base";
  const host = new FakeSettingsHost({
    mcpUrl,
    uiLocale: "en",
    pollIntervalSeconds: 60,
    navigationMemory: {
      [connectionKey]: { workspaceId: 1, section: "overview" },
    },
  });
  const staleBase = { revision: host.revision, values: clone(host.values) };
  host.external((values) => {
    values.uiLocale = "zh-CN";
    values.navigationMemory = {
      [connectionKey]: { workspaceId: 1, section: "tools" },
      [otherConnectionKey]: { workspaceId: 2, section: "skills" },
    };
  });

  await queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 1, section: "overview" },
    mode: "select",
    base: staleBase,
  });
  await whenHostSettingsIdle(hostId);

  const saved = host.values as {
    mcpUrl: string;
    uiLocale: string;
    navigationMemory: Record<string, unknown>;
  };
  assert.deepEqual(saved.navigationMemory[connectionKey], {
    workspaceId: 1,
    section: "overview",
  });
  assert.deepEqual(saved.navigationMemory[otherConnectionKey], {
    workspaceId: 2,
    section: "skills",
  });
  assert.equal(saved.uiLocale, "zh-CN");
  assert.equal(saved.mcpUrl, mcpUrl);
  assert.equal(host.writes.length, 1);
  resetSettingsSyncForTests();
});

test("rapid navigation switches coalesce to the last selection and stay serial", async () => {
  resetSettingsSyncForTests();
  const hostId = "host-rapid";
  const host = new FakeSettingsHost({ navigationMemory: {} });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started!: () => void;
  const firstStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  host.onWrite = async (call) => {
    if (call === 1) {
      started();
      await gate;
    }
  };
  const base = { revision: host.revision, values: clone(host.values) };
  const first = queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 1, section: "overview" },
    mode: "select",
    base,
  });
  await firstStarted;
  const second = queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 1, section: "skills" },
    mode: "select",
    base,
  });
  const third = queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 2, section: "tools" },
    mode: "select",
    base,
  });
  assert.deepEqual(pendingNavigationEntry(hostId, connectionKey), {
    workspaceId: 2,
    section: "tools",
  });
  release();
  await Promise.all([first, second, third]);
  await whenHostSettingsIdle(hostId);

  assert.equal(host.writes.length, 2);
  const memory = (host.values.navigationMemory as Record<string, unknown>)[connectionKey];
  assert.deepEqual(memory, { workspaceId: 2, section: "tools" });
  assert.equal(pendingNavigationEntry(hostId, connectionKey), null);
  resetSettingsSyncForTests();
});

test("in-flight writes survive unmount and immediate re-entry sees the pending choice", async () => {
  resetSettingsSyncForTests();
  const hostId = "host-reentry";
  const host = new FakeSettingsHost({ navigationMemory: {} });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started!: () => void;
  const firstStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  host.onWrite = async (call) => {
    if (call === 1) {
      started();
      await gate;
    }
  };
  const pending = queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 2, section: "overview" },
    mode: "select",
    base: { revision: host.revision, values: clone(host.values) },
  });
  await firstStarted;
  // A fresh mount before the flush completes reads the queued selection.
  assert.deepEqual(pendingNavigationEntry(hostId, connectionKey), {
    workspaceId: 2,
    section: "overview",
  });
  release();
  await pending;
  await whenHostSettingsIdle(hostId);
  assert.deepEqual(
    (host.values.navigationMemory as Record<string, unknown>)[connectionKey],
    { workspaceId: 2, section: "overview" },
  );
  resetSettingsSyncForTests();
});

test("the first idle selection writes immediately and later choices coalesce in the short window", async () => {
  resetSettingsSyncForTests();
  const hostId = "host-coalesce-window";
  const host = new FakeSettingsHost({ navigationMemory: {} });
  const base = { revision: host.revision, values: clone(host.values) };
  const first = queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 1, section: "overview" },
    mode: "select",
    base,
  });
  await first;
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(host.writes.length, 1);
  assert.deepEqual(
    (host.values.navigationMemory as Record<string, unknown>)[connectionKey],
    { workspaceId: 1, section: "overview" },
  );

  const second = queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 1, section: "tools" },
    mode: "select",
    base,
  });
  const third = queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 1, section: "skills" },
    mode: "select",
    base,
  });
  assert.deepEqual(pendingNavigationEntry(hostId, connectionKey), {
    workspaceId: 1,
    section: "skills",
  });
  await Promise.all([second, third]);
  await whenHostSettingsIdle(hostId);
  assert.equal(host.writes.length, 2);
  assert.deepEqual(
    (host.values.navigationMemory as Record<string, unknown>)[connectionKey],
    { workspaceId: 1, section: "skills" },
  );
  resetSettingsSyncForTests();
});

test("flushing on exit submits a coalesced trailing selection promptly", async () => {
  resetSettingsSyncForTests();
  const hostId = "host-flush-exit";
  const host = new FakeSettingsHost({ navigationMemory: {} });
  const base = { revision: host.revision, values: clone(host.values) };
  await queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 1, section: "overview" },
    mode: "select",
    base,
  });
  const trailing = queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 1, section: "tools" },
    mode: "select",
    base,
  });
  flushNavigationMemory(hostId);
  await new Promise((resolve) => setTimeout(resolve, 20));
  const writesAfterFlush = host.writes.length;
  await trailing;
  await whenHostSettingsIdle(hostId);
  assert.equal(writesAfterFlush, 2);
  assert.equal(host.writes.length, 2);
  assert.deepEqual(
    (host.values.navigationMemory as Record<string, unknown>)[connectionKey],
    { workspaceId: 1, section: "tools" },
  );
  resetSettingsSyncForTests();
});

test("repair never overwrites a newer choice written by another window", async () => {
  resetSettingsSyncForTests();
  const hostId = "host-repair";
  const host = new FakeSettingsHost({
    navigationMemory: {
      [connectionKey]: { workspaceId: 2, section: "tools" },
    },
  });
  const staleBase = {
    revision: "rev-old",
    values: {
      navigationMemory: {
        [connectionKey]: { workspaceId: 99, section: "overview" },
      },
    },
  };
  await queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 2, section: "overview" },
    mode: "repair",
    expectedEntry: { workspaceId: 99, section: "overview" },
    base: staleBase,
  });
  await whenHostSettingsIdle(hostId);
  assert.equal(host.writes.length, 0);
  assert.deepEqual(
    (host.values.navigationMemory as Record<string, unknown>)[connectionKey],
    { workspaceId: 2, section: "tools" },
  );
  resetSettingsSyncForTests();
});

test("settings patches merge only changed fields onto the latest document", async () => {
  resetSettingsSyncForTests();
  const hostId = "host-patch";
  const host = new FakeSettingsHost({
    mcpUrl: "https://example.test/api/mcp/<old>/",
    documentCliConsent: false,
    uiLocale: "auto",
    navigationMemory: {},
  });
  const staleBase = { revision: host.revision, values: clone(host.values) };
  host.external((values) => {
    values.mcpUrl = mcpUrl;
    values.documentCliConsent = true;
    values.navigationMemory = {
      [otherConnectionKey]: { workspaceId: 5, section: "skills" },
    };
  });

  const outcome = await enqueueSettingsPatch({
    hostId,
    transport: host,
    patch: { uiLocale: "en" },
    base: staleBase,
  });
  await whenHostSettingsIdle(hostId);
  assert.equal(outcome.ok, true);
  assert.equal(host.values.mcpUrl, mcpUrl);
  assert.equal(host.values.documentCliConsent, true);
  assert.equal(host.values.uiLocale, "en");
  assert.deepEqual(host.values.navigationMemory, {
    [otherConnectionKey]: { workspaceId: 5, section: "skills" },
  });
  resetSettingsSyncForTests();
});

test("conflict retries are bounded and never loop forever", async () => {
  resetSettingsSyncForTests();
  const hostId = "host-conflict";
  const conflicting: SettingsTransport = {
    async read() {
      reads += 1;
      return {
        status: "ready",
        revision: "server-newer",
        values: { navigationMemory: {} },
      };
    },
    async write() {
      writes += 1;
      return { status: "conflict", error: "conflict" };
    },
  };
  let reads = 0;
  let writes = 0;
  const outcome = await enqueueSettingsPatch({
    hostId,
    transport: conflicting,
    patch: { uiLocale: "en" },
    base: { revision: "stale", values: { navigationMemory: {} } },
  });
  await whenHostSettingsIdle(hostId);
  assert.equal(outcome.ok, false);
  assert.equal(writes, MAX_SETTINGS_WRITE_ATTEMPTS);
  assert.equal(reads, MAX_SETTINGS_WRITE_ATTEMPTS);
  resetSettingsSyncForTests();
});

test("an already-satisfied repair is skipped without another write", async () => {
  resetSettingsSyncForTests();
  const hostId = "host-repair-noop";
  const host = new FakeSettingsHost({
    navigationMemory: {
      [connectionKey]: { workspaceId: 2, section: "overview" },
    },
  });
  await queueNavigationMemory({
    hostId,
    transport: host,
    connectionKey,
    entry: { workspaceId: 2, section: "overview" },
    mode: "repair",
    expectedEntry: { workspaceId: 99, section: "overview" },
    base: { revision: host.revision, values: clone(host.values) },
  });
  await whenHostSettingsIdle(hostId);
  assert.equal(host.writeCalls, 0);
  resetSettingsSyncForTests();
});
