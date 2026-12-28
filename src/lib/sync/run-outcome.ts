/**
 * Reading run outcomes out of SyncMetadata rows. Pure: rows in, last run out.
 *
 * A row's `lastSyncAt` is its last success. A run marker (`run:<script>`, see run-marker.ts) also
 * keeps its last failure in `extra.lastFailure`, without touching `lastSyncAt`.
 */

import path from "node:path";
import type { PipelineLastRun } from "@/config/pipeline-registry";

export const RUN_KEY_PREFIX = "run:";

export interface RunFailure {
  at: string;
  error: string;
}

export interface SyncMetadataRunRow {
  lastSyncAt: Date | null;
  lastDurationS: number | null;
  itemCount: number | null;
  extra: unknown;
}

/**
 * `scripts/sync-photos.ts` → `run:sync-photos`. Read from the script path rather than the npm
 * script name: sync-daily starts its steps with `npx tsx`, and they inherit its npm environment.
 */
export function runKeyFromScriptPath(scriptPath: string | undefined): string | null {
  if (!scriptPath) return null;
  const name = path.basename(scriptPath).replace(/\.[cm]?[jt]s$/, "");
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) return null;
  return `${RUN_KEY_PREFIX}${name}`;
}

export function readLastFailure(extra: unknown): RunFailure | null {
  if (!extra || typeof extra !== "object") return null;
  const failure = (extra as { lastFailure?: unknown }).lastFailure;
  if (!failure || typeof failure !== "object") return null;
  const { at, error } = failure as { at?: unknown; error?: unknown };
  if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return null;
  return { at, error: typeof error === "string" ? error : "" };
}

const NO_RUN: PipelineLastRun = {
  lastRunAt: null,
  durationS: null,
  itemCount: null,
  error: null,
  status: null,
};

/**
 * The latest event across the rows of one pipeline: its last success, unless a failure came
 * after it, in which case the pipeline reads as failed until the next success.
 */
export function lastRunFromMetadataRows(rows: SyncMetadataRunRow[]): PipelineLastRun {
  let success: SyncMetadataRunRow | null = null;
  let failure: RunFailure | null = null;

  for (const row of rows) {
    if (row.lastSyncAt && (!success?.lastSyncAt || row.lastSyncAt > success.lastSyncAt)) {
      success = row;
    }
    const rowFailure = readLastFailure(row.extra);
    if (rowFailure && (!failure || Date.parse(rowFailure.at) > Date.parse(failure.at))) {
      failure = rowFailure;
    }
  }

  const successAt = success?.lastSyncAt ?? null;
  if (failure && (!successAt || Date.parse(failure.at) > successAt.getTime())) {
    return {
      lastRunAt: new Date(failure.at),
      durationS: null,
      itemCount: null,
      error: failure.error || null,
      status: "failed",
    };
  }

  if (!success || !successAt) return NO_RUN;
  return {
    lastRunAt: successAt,
    durationS: success.lastDurationS,
    itemCount: success.itemCount,
    error: null,
    status: "completed",
  };
}
