/**
 * Run marker: one SyncMetadata row per sync script, written by the shared CLI runner.
 *
 * The scheduled syncs run on GitHub Actions, which writes no SyncJob row, and most services keep
 * SyncMetadata keys of their own making (`votes-an-zip:17:recent`, `factchecks:search-rotation`).
 * The admin pipeline dashboard had nothing stable to read and showed those syncs as "unknown".
 * This row says only that a script ended, when, and how: `lastSyncAt` is the last successful run,
 * `extra.lastFailure` the last failed one. It triggers no downstream work.
 */

import type { Prisma } from "@/generated/prisma";
import { db } from "../db";
import { createSyncLogger } from "./logger";
import type { RunFailure } from "./run-outcome";

const log = createSyncLogger("run-marker");

/** Longest error message kept on the row: enough to recognise the failure, no stack. */
const MAX_ERROR_LENGTH = 500;

async function readExtra(sourceKey: string): Promise<Record<string, unknown>> {
  const row = await db.syncMetadata.findUnique({
    where: { sourceKey },
    select: { extra: true },
  });
  const extra = row?.extra;
  return extra && typeof extra === "object" && !Array.isArray(extra)
    ? (extra as Record<string, unknown>)
    : {};
}

/**
 * Record a successful run. Best effort: a marker that cannot be written never fails the sync.
 */
export async function recordRunSuccess(
  sourceKey: string,
  run: { durationS: number; stats: Record<string, number> }
): Promise<void> {
  try {
    const extra = { ...(await readExtra(sourceKey)), stats: run.stats };
    const data = {
      lastSyncAt: new Date(),
      lastDurationS: run.durationS,
      extra: extra as Prisma.InputJsonObject,
    };
    await db.syncMetadata.upsert({
      where: { sourceKey },
      create: { sourceKey, ...data },
      update: data,
    });
  } catch (error) {
    log.warn(`Marqueur de passage non écrit (${sourceKey})`, { error });
  }
}

/**
 * Record a failed run, keeping the date of the last success. Best effort, like the success.
 */
export async function recordRunFailure(sourceKey: string, error: string): Promise<void> {
  try {
    const lastFailure: RunFailure = {
      at: new Date().toISOString(),
      error: error.slice(0, MAX_ERROR_LENGTH),
    };
    const extra: Record<string, unknown> = { ...(await readExtra(sourceKey)), lastFailure };
    await db.syncMetadata.upsert({
      where: { sourceKey },
      create: { sourceKey, lastSyncAt: null, extra: extra as Prisma.InputJsonObject },
      update: { extra: extra as Prisma.InputJsonObject },
    });
  } catch (writeError) {
    log.warn(`Échec non enregistré (${sourceKey})`, { error: writeError });
  }
}
