import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { markReviewedNoChange } from "./actions";

export type NoChangeBatchResult = {
  /** Follow-ups recorded as « Rien de neuf ». */
  done: number;
  /** Affairs left for a one-by-one review, with the reason the batch skipped them. */
  skipped: { affairId: string; title: string; reason: "not_batchable" | "other" }[];
};

/**
 * « Rien de neuf » on several due follow-ups. Each affair goes through `markReviewedNoChange` in
 * its own transaction, under its own lock, with the batch guard: a follow-up that changed since
 * the page was read (flag raised, date set, proposal filed) is skipped, never overwritten.
 *
 * Not all-or-nothing on purpose: each review is independent and writes nothing public, so one
 * affair that moved does not hold back the others. The skipped ones are named for a manual look.
 * Sequential, one pool connection at a time; the ids are bounded by the action's schema.
 */
export async function markReviewedNoChangeBatch(
  affairIds: string[],
  actorId: string,
  now: Date = new Date()
): Promise<NoChangeBatchResult> {
  const [affairs, proposals] = await Promise.all([
    db.affair.findMany({ where: { id: { in: affairIds } }, select: { id: true, title: true } }),
    db.affairUpdateProposal.findMany({
      where: { affairId: { in: affairIds }, status: "PENDING" },
      select: { affairId: true },
    }),
  ]);
  const titles = new Map(affairs.map((affair) => [affair.id, affair.title]));
  const withProposal = new Set(proposals.map((proposal) => proposal.affairId));

  const result: NoChangeBatchResult = { done: 0, skipped: [] };
  for (const affairId of affairIds) {
    const outcome = await markReviewedNoChange({
      affairId,
      requestKey: randomUUID(),
      actorId,
      now,
      batch: { hasPendingProposal: withProposal.has(affairId) },
    });
    if (outcome.ok) {
      result.done += 1;
    } else {
      result.skipped.push({
        affairId,
        title: titles.get(affairId) ?? affairId,
        reason: outcome.reason === "not_batchable" ? "not_batchable" : "other",
      });
    }
  }
  return result;
}
