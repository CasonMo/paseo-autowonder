import assert from "node:assert/strict";
import test from "node:test";
import {
  autowonderSettings,
  autowonderSettingsSchema,
  migrateAutoWonderSettings,
} from "../shared/contracts";
import { NAV_ITEMS } from "../shared/navigation";

test("host settings migrate v1-v5 to v6 while preserving stored fields", () => {
  assert.equal(autowonderSettings.version, 6);
  const mcpUrl = "https://example.test/api/mcp/<token>/";

  const migratedV1 = migrateAutoWonderSettings({ mcpUrl, legacy: "keep" }, 1);
  assert.equal(migratedV1.mcpUrl, mcpUrl);
  assert.equal(migratedV1.legacy, "keep");
  assert.equal(migratedV1.webBaseUrl, "");
  assert.equal(migratedV1.pollIntervalSeconds, 60);
  assert.equal(migratedV1.riskRadarEnabled, true);
  assert.equal(migratedV1.documentCliConsent, false);
  assert.equal(migratedV1.uiLocale, "auto");
  assert.deepEqual(migratedV1.navigationMemory, {});

  const v4 = {
    mcpUrl,
    webBaseUrl: "https://example.test",
    pollIntervalSeconds: 30,
    riskRadarEnabled: false,
    documentCliConsent: true,
    uiLocale: "en",
  };
  assert.deepEqual(migrateAutoWonderSettings(v4, 4), {
    ...v4,
    navigationMemory: {},
  });

  const existingMemory = {
    "connection-a": { workspaceId: 7, section: "skills" },
  };
  const migratedV5 = migrateAutoWonderSettings(v4, 5);
  assert.equal(migratedV5.mcpUrl, mcpUrl);
  assert.equal(migratedV5.webBaseUrl, v4.webBaseUrl);
  assert.equal(migratedV5.pollIntervalSeconds, 30);
  assert.equal(migratedV5.riskRadarEnabled, false);
  assert.equal(migratedV5.documentCliConsent, true);
  assert.equal(migratedV5.uiLocale, "en");
  assert.deepEqual(migratedV5.navigationMemory, {});
  assert.deepEqual(
    migrateAutoWonderSettings({ ...v4, navigationMemory: existingMemory }, 5)
      .navigationMemory,
    existingMemory,
  );

  const v6 = { ...v4, navigationMemory: existingMemory };
  assert.deepEqual(migrateAutoWonderSettings(v6, 6), v6);
});

test("navigation memory drops malformed entries individually and validates sections", () => {
  const parsed = autowonderSettingsSchema.parse({
    mcpUrl: "https://example.test/api/mcp/<token>/",
    navigationMemory: {
      good: { workspaceId: 7, section: "skills", ignored: true },
      second: { workspaceId: 8, section: "tools" },
      unknownSection: { workspaceId: 7, section: "not-a-page" },
      badWorkspace: { workspaceId: 0, section: "skills" },
      fractionalWorkspace: { workspaceId: 1.5, section: "skills" },
      badType: "nope",
    },
  });
  assert.deepEqual(parsed.navigationMemory, {
    good: { workspaceId: 7, section: "skills" },
    second: { workspaceId: 8, section: "tools" },
  });

  for (const item of NAV_ITEMS) {
    const ok = autowonderSettingsSchema.parse({
      navigationMemory: { k: { workspaceId: 1, section: item.id } },
    });
    assert.deepEqual(ok.navigationMemory.k, { workspaceId: 1, section: item.id });
  }

  const corrupted = autowonderSettingsSchema.parse({ navigationMemory: ["bad"] });
  assert.deepEqual(corrupted.navigationMemory, {});
});
