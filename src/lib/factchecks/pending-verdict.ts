import type { Prisma } from "@/generated/prisma";

/**
 * A fact-check read from a newsroom's RSS feed arrives without what a ClaimReview carries: the
 * verified statement and the newsroom's verdict. It is stored as a draft with both left empty,
 * and a person fills them in from the article before it can be published. Poligraph never
 * writes a verdict of its own: the admin copies the newsroom's.
 *
 * The empty textual verdict is the marker. `verdictRating` cannot be null in the schema, so such
 * a draft holds UNVERIFIABLE as a placeholder that no public page reads: every public query
 * requires PUBLISHED, and `canPublishFactCheck` refuses to publish while the verdict is empty.
 *
 * Three forms of the same rule: the predicate, the Prisma filter and the publication guard.
 */
export const PENDING_VERDICT = "";

export function isPendingVerdict(factCheck: { verdict: string }): boolean {
  return factCheck.verdict.trim() === PENDING_VERDICT;
}

export const PENDING_VERDICT_WHERE = {
  verdict: PENDING_VERDICT,
} satisfies Prisma.FactCheckWhereInput;

/** A fact-check without a newsroom verdict never reaches PUBLISHED; any other move is allowed. */
export function canPublishFactCheck(factCheck: { verdict: string }, nextStatus: string): boolean {
  return nextStatus !== "PUBLISHED" || !isPendingVerdict(factCheck);
}
