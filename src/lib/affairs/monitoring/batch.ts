import type { MonitoringDateOrigin, MonitoringDueReason, MonitoringFlag } from "@/generated/prisma";

/**
 * Which follow-ups may take « Rien de neuf » in a batch.
 *
 * Only a routine check that fell due: a cadence review, or the end of the appeal window of a
 * closed affair. Everything that carries information stays one by one: a signal or a guard-rail
 * flag raised by the routine, a date announced for the affair (deliberation, hearing), a review
 * date an editor set by hand with a note, and an affair with a pending update proposal.
 *
 * « Rien de neuf » writes to the follow-up only (check row, next review date). It never changes
 * the affair, its publication or what the public pages show.
 */
const BATCHABLE_DUE_REASONS: readonly MonitoringDueReason[] = ["CADENCE", "DELAI_RECOURS"];

export function canBatchNoChange(m: {
  active: boolean;
  nextReviewAt: Date;
  dueReason: MonitoringDueReason;
  dateOrigin: MonitoringDateOrigin;
  flaggedReason: MonitoringFlag | null;
  hasPendingProposal: boolean;
  /** Paris day, 00:00 UTC. */
  today: Date;
}): boolean {
  return (
    m.active &&
    m.flaggedReason === null &&
    m.nextReviewAt <= m.today &&
    BATCHABLE_DUE_REASONS.includes(m.dueReason) &&
    m.dateOrigin === "CADENCE" &&
    !m.hasPendingProposal
  );
}
