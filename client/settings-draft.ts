import type { AutoWonderSettingsValues } from "../shared/contracts";

export type SettingsUiLocale = "auto" | "zh-CN" | "en";

export interface VisibleSettingsValues {
  mcpUrl: string;
  webBaseUrl: string;
  pollIntervalSeconds: number;
  riskRadarEnabled: boolean;
  documentCliConsent: boolean;
  uiLocale: SettingsUiLocale;
}

export interface SettingsDraftState {
  url: string;
  webBaseUrl: string;
  pollSeconds: string;
  riskRadarEnabled: boolean;
  documentCliConsent: boolean;
  uiLocale: SettingsUiLocale;
}

export type VisibleSettingsField = keyof VisibleSettingsValues;

export function visibleSettingsValues(
  values: Pick<
    AutoWonderSettingsValues,
    | "mcpUrl"
    | "webBaseUrl"
    | "pollIntervalSeconds"
    | "riskRadarEnabled"
    | "documentCliConsent"
    | "uiLocale"
  >,
): VisibleSettingsValues {
  return {
    mcpUrl: values.mcpUrl,
    webBaseUrl: values.webBaseUrl,
    pollIntervalSeconds: values.pollIntervalSeconds,
    riskRadarEnabled: values.riskRadarEnabled,
    documentCliConsent: values.documentCliConsent,
    uiLocale: values.uiLocale,
  };
}

export function draftFromVisible(values: VisibleSettingsValues): SettingsDraftState {
  return {
    url: values.mcpUrl,
    webBaseUrl: values.webBaseUrl,
    pollSeconds: String(values.pollIntervalSeconds),
    riskRadarEnabled: values.riskRadarEnabled,
    documentCliConsent: values.documentCliConsent,
    uiLocale: values.uiLocale,
  };
}

export interface DraftSyncResult {
  draft: SettingsDraftState;
  changed: boolean;
  resetPing: boolean;
  updatedFields: VisibleSettingsField[];
}

/**
 * Syncs a Settings draft from host updates. Hidden-only revisions (navigation
 * memory writes) produce no visible change and leave the draft untouched.
 * Dirty user fields are preserved when another window changes the document.
 */
export function planDraftSync(input: {
  previousStored: VisibleSettingsValues | null;
  nextStored: VisibleSettingsValues;
  draft: SettingsDraftState;
  dirty: ReadonlySet<VisibleSettingsField>;
}): DraftSyncResult {
  const nextDraft = draftFromVisible(input.nextStored);
  if (!input.previousStored) {
    return {
      draft: nextDraft,
      changed: false,
      resetPing: false,
      updatedFields: [],
    };
  }
  const previous = input.previousStored;
  const current = input.nextStored;
  const draft = { ...input.draft };
  const updatedFields: VisibleSettingsField[] = [];
  if (previous.mcpUrl !== current.mcpUrl && !input.dirty.has("mcpUrl")) {
    draft.url = nextDraft.url;
    updatedFields.push("mcpUrl");
  }
  if (previous.webBaseUrl !== current.webBaseUrl && !input.dirty.has("webBaseUrl")) {
    draft.webBaseUrl = nextDraft.webBaseUrl;
    updatedFields.push("webBaseUrl");
  }
  if (
    previous.pollIntervalSeconds !== current.pollIntervalSeconds &&
    !input.dirty.has("pollIntervalSeconds")
  ) {
    draft.pollSeconds = nextDraft.pollSeconds;
    updatedFields.push("pollIntervalSeconds");
  }
  if (
    previous.riskRadarEnabled !== current.riskRadarEnabled &&
    !input.dirty.has("riskRadarEnabled")
  ) {
    draft.riskRadarEnabled = nextDraft.riskRadarEnabled;
    updatedFields.push("riskRadarEnabled");
  }
  if (
    previous.documentCliConsent !== current.documentCliConsent &&
    !input.dirty.has("documentCliConsent")
  ) {
    draft.documentCliConsent = nextDraft.documentCliConsent;
    updatedFields.push("documentCliConsent");
  }
  if (previous.uiLocale !== current.uiLocale && !input.dirty.has("uiLocale")) {
    draft.uiLocale = nextDraft.uiLocale;
    updatedFields.push("uiLocale");
  }
  return {
    draft,
    changed: updatedFields.length > 0,
    resetPing: updatedFields.includes("mcpUrl"),
    updatedFields,
  };
}

/**
 * Produces a partial settings patch containing only user-edited fields whose
 * values differ from the last observed stored values.
 */
export function buildVisiblePatch(input: {
  next: VisibleSettingsValues;
  stored: VisibleSettingsValues | null;
  dirty: ReadonlySet<VisibleSettingsField>;
}): Partial<VisibleSettingsValues> {
  const patch: Partial<VisibleSettingsValues> = {};
  for (const field of [
    "mcpUrl",
    "webBaseUrl",
    "pollIntervalSeconds",
    "riskRadarEnabled",
    "documentCliConsent",
    "uiLocale",
  ] as const) {
    if (!input.dirty.has(field)) continue;
    if (input.stored && input.stored[field] === input.next[field]) continue;
    (patch as Record<string, unknown>)[field] = input.next[field];
  }
  return patch;
}
