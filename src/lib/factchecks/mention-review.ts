import { Prisma } from "@/generated/prisma";

/**
 * Which fact-check mentions count as a real link between a fact-check and a politician.
 *
 * The sync links a politician on their full name, or on their last name alone. A last name alone
 * is a weak signal: "Gérard" in "Gérard Curnier" was linked to Félicie Gérard, and one fact-check
 * naming "Leclerc" was linked to every published Leclerc. Such a mention stays visible in the admin
 * but feeds no indexation signal until an admin validates it (`reviewedAt`) or removes it (which
 * also blocks the pair for later syncs, see `recordMentionBlock`).
 *
 * How the name was matched is stored by the writer (`fullNameMatch`), never read from the name: a
 * space in the name used to stand for a full name, and every last name with a particle passed as
 * one. "le maire de Nice" was published as a fact-check about Bruno Le Maire, "Île-de-France" as
 * one about Guillain De France (December 2026: 9 of the 11 published such mentions were wrong).
 *
 * Three forms of the same rule, kept equal by `mention-review.test.ts`: the predicate for code that
 * holds a row, the Prisma filter, and the SQL filter for raw queries (sitemap).
 */

export interface MentionReviewFields {
  fullNameMatch: boolean;
  reviewedAt: Date | string | null;
}

/** True when the mention still waits for an admin decision before it counts. */
export function needsMentionReview(mention: MentionReviewFields): boolean {
  return mention.reviewedAt == null && !mention.fullNameMatch;
}

/** Prisma filter of the mentions that count. */
export const CONFIRMED_MENTION_WHERE = {
  OR: [{ reviewedAt: { not: null } }, { fullNameMatch: true }],
} satisfies Prisma.FactCheckMentionWhereInput;

/** Prisma filter of the mentions waiting for review: the exact complement of the one above. */
export const MENTION_TO_REVIEW_WHERE = {
  reviewedAt: null,
  fullNameMatch: false,
} satisfies Prisma.FactCheckMentionWhereInput;

/**
 * SQL form of CONFIRMED_MENTION_WHERE. Only fixed aliases are accepted, so no caller can
 * interpolate an arbitrary identifier.
 */
export function getConfirmedMentionSqlWhere(alias: "f" | "m" = "f"): Prisma.Sql {
  if (alias === "m") {
    return Prisma.sql`(m."reviewedAt" IS NOT NULL OR m."fullNameMatch")`;
  }
  return Prisma.sql`(f."reviewedAt" IS NOT NULL OR f."fullNameMatch")`;
}
