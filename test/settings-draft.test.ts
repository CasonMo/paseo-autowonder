import assert from "node:assert/strict";
import test from "node:test";
import {
  buildVisiblePatch,
  draftFromVisible,
  planDraftSync,
  type VisibleSettingsValues,
} from "../client/settings-draft";

const stored: VisibleSettingsValues = {
  mcpUrl: "https://example.test/api/mcp/<token>/",
  webBaseUrl: "",
  pollIntervalSeconds: 60,
  riskRadarEnabled: true,
  documentCliConsent: false,
  uiLocale: "auto",
};

test("hidden-only settings revisions leave the draft untouched", () => {
  const draft = {
    ...draftFromVisible(stored),
    url: "https://example.test/draft",
    webBaseUrl: "https://example.test/web",
  };
  const result = planDraftSync({
    previousStored: stored,
    nextStored: { ...stored },
    draft,
    dirty: new Set(["mcpUrl", "webBaseUrl"]),
  });
  assert.equal(result.changed, false);
  assert.equal(result.resetPing, false);
  assert.deepEqual(result.draft, draft);
});

test("external visible changes update untouched fields and preserve dirty drafts", () => {
  const draft = {
    ...draftFromVisible(stored),
    url: "https://example.test/my-draft",
  };
  const result = planDraftSync({
    previousStored: stored,
    nextStored: {
      ...stored,
      mcpUrl: "https://example.test/external",
      uiLocale: "en",
      pollIntervalSeconds: 120,
    },
    draft,
    dirty: new Set(["mcpUrl"]),
  });
  assert.equal(result.changed, true);
  assert.equal(result.resetPing, false);
  assert.deepEqual(result.updatedFields.sort(), ["pollIntervalSeconds", "uiLocale"]);
  assert.equal(result.draft.url, "https://example.test/my-draft");
  assert.equal(result.draft.uiLocale, "en");
  assert.equal(result.draft.pollSeconds, "120");
});

test("external URL changes reset ping only when the draft is not dirty", () => {
  const result = planDraftSync({
    previousStored: stored,
    nextStored: { ...stored, mcpUrl: "https://example.test/external" },
    draft: draftFromVisible(stored),
    dirty: new Set(),
  });
  assert.equal(result.resetPing, true);
  assert.deepEqual(result.updatedFields, ["mcpUrl"]);
  assert.equal(result.draft.url, "https://example.test/external");
});

test("settings patches include only user-edited fields that differ from storage", () => {
  const next: VisibleSettingsValues = {
    ...stored,
    mcpUrl: "https://example.test/api/mcp/<token>/",
    pollIntervalSeconds: 30,
    uiLocale: "zh-CN",
  };
  const patch = buildVisiblePatch({
    next,
    stored,
    dirty: new Set(["mcpUrl", "pollIntervalSeconds", "uiLocale"]),
  });
  assert.deepEqual(patch, {
    pollIntervalSeconds: 30,
    uiLocale: "zh-CN",
  });
  assert.equal("mcpUrl" in patch, false);
  assert.equal("documentCliConsent" in patch, false);
});
