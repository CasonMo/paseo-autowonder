export interface ConnectionSnapshot {
  hostId: string;
  scope: string;
  mcpUrl: string;
}

export interface LiveConnectionSnapshot extends ConnectionSnapshot {
  ready: boolean;
}

export function connectionMatches(
  current: LiveConnectionSnapshot,
  expected: ConnectionSnapshot | null,
): boolean {
  return Boolean(
    expected &&
      current.ready &&
      current.hostId === expected.hostId &&
      current.scope === expected.scope &&
      current.mcpUrl === expected.mcpUrl,
  );
}

/**
 * Consent must never be written onto a document whose connection switched
 * while the user was confirming. Conflict retries re-check the latest host URL.
 */
export function documentConsentPatchForConnection(
  expectedUrl: string,
): (latest: Record<string, unknown>) => Record<string, unknown> | null {
  return (latest) => {
    const latestUrl = typeof latest.mcpUrl === "string" ? latest.mcpUrl.trim() : "";
    if (latestUrl !== expectedUrl) return null;
    return { documentCliConsent: true };
  };
}
