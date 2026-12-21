import { asNumber, asRecord } from "../lib";

/**
 * Run-level scheduled task transitions must use the selected run's version,
 * which can differ from the parent task version.
 */
export function resolveRunVersion(
  run: Record<string, unknown>,
  selectedRun?: Record<string, unknown>,
): number | undefined {
  const direct = asNumber(run.version);
  if (direct !== undefined) return direct;
  const nested = asNumber(asRecord(run.run).version);
  if (nested !== undefined) return nested;
  return asNumber(selectedRun?.version);
}

export function runTransitionAvailable(input: {
  status: string;
  action: "pause-run" | "resume-run" | "cancel-run";
  version: number | undefined;
  loading: boolean;
  failed?: boolean;
  busy: boolean;
}): boolean {
  if (input.loading || input.failed === true || input.busy || input.version === undefined) {
    return false;
  }
  if (input.action === "pause-run") return input.status === "RUNNING";
  if (input.action === "resume-run") return input.status === "PAUSED";
  return input.status === "RUNNING" || input.status === "PAUSED";
}

export interface RunCancelConfirmation {
  runId: number;
  version: number;
}

export function isRunCancelConfirmed(
  confirmation: RunCancelConfirmation | null,
  runId: number | null,
  version: number | undefined,
): boolean {
  return (
    confirmation !== null &&
    runId !== null &&
    version !== undefined &&
    confirmation.runId === runId &&
    confirmation.version === version
  );
}
