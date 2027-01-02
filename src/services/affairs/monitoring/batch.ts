import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import type { RequestMeta } from "@/lib/security/audit";
import { markReviewedNoChange } from "./actions";

export type NoChangeBatchResult = {
  /** Follow-ups recorded as « Rien de neuf ». */
  done: number;
  /** Affairs whose follow-up changed since the page was read: to review one by one. */
  changed: string[];
  /** Affairs that could not be processed (missing, follow-up gone, database error). */
  failed: string[];
};

/**
 * « Rien de neuf » on several due follow-ups. Each affair goes through `markReviewedNoChange` in
 * its own transaction, under its own lock, with the batch guard: a follow-up that changed since
 * the page was read (flag raised, date set, proposal filed, affair unpublished) is skipped, never
 * overwritten.
 *
 * Not all-or-nothing on purpose: each review is independent and writes nothing public, so one
 * affair that moved does not hold back the others, and an error on one does not hide the ones
 * already recorded. Sequential, one pool connection at a time; the ids are bounded by the
 * action's schema.
 */
export async function markReviewedNoChangeBatch(
  affairIds: string[],
  actorId: string,
  meta: RequestMeta,
  now: Date = new Date()
): Promise<NoChangeBatchResult> {
  const changedIds: string[] = [];
  const failedIds: string[] = [];
  let done = 0;
  for (const affairId of affairIds) {
    try {
      const outcome = await markReviewedNoChange({
        affairId,
        requestKey: randomUUID(),
        actorId,
        now,
        batch: true,
        audit: meta,
      });
      if (outcome.ok) done += 1;
      else if (outcome.reason === "not_batchable") changedIds.push(affairId);
      else failedIds.push(affairId);
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "[monitoring] batch no-change failed",
          affairId,
          error: error instanceof Error ? error.message : String(error),
        })
      );
      failedIds.push(affairId);
    }
  }

  const skipped = [...changedIds, ...failedIds];
  // Best effort: the reviews are committed, a failed lookup only costs the titles.
  const titles = new Map<string, string>();
  if (skipped.length > 0) {
    try {
      const affairs = await db.affair.findMany({
        where: { id: { in: skipped } },
        select: { id: true, title: true },
      });
      for (const affair of affairs) titles.set(affair.id, affair.title);
    } catch {
      // Fall back to the ids.
    }
  }
  const title = (id: string) => titles.get(id) ?? id;
  return { done, changed: changedIds.map(title), failed: failedIds.map(title) };
}
