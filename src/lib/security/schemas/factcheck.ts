import { z } from "zod/v4";
import { SCRUTIN_THEMES } from "@/config/scrutin-themes";

const VALID_RATINGS = [
  "TRUE",
  "MOSTLY_TRUE",
  "HALF_TRUE",
  "MISLEADING",
  "OUT_OF_CONTEXT",
  "MOSTLY_FALSE",
  "FALSE",
  "UNVERIFIABLE",
] as const;

const VALID_STATUSES = ["PUBLISHED", "DRAFT", "ARCHIVED", "EXCLUDED", "REJECTED"] as const;

export const updateFactcheckSchema = z.object({
  publicationStatus: z.enum(VALID_STATUSES).optional(),
  verdictRating: z.enum(VALID_RATINGS).optional(),
});

/**
 * What an admin copies from the newsroom's article for a fact-check read from an RSS feed: the
 * verified statement, who made it when the article says so, the newsroom's verdict in its own
 * words, and the normalized rating. `publish` also makes it public in the same step.
 */
export const enterFactcheckVerdictSchema = z.object({
  claimText: z.string().trim().min(10).max(1000),
  claimant: z.string().trim().max(200).nullable().optional(),
  verdict: z.string().trim().min(2).max(120),
  verdictRating: z.enum(VALID_RATINGS),
  publish: z.boolean().default(false),
});

export const addFactcheckMentionSchema = z.object({
  politicianId: z.string().min(1),
  isClaimant: z.boolean().default(false),
});

/**
 * Admin edit of one mention: toggle the author flag, or validate a mention matched on a single word.
 * Validation is one-way: an admin who disagrees removes the mention (DELETE), which also blocks the
 * pair for later syncs.
 */
export const updateMentionSchema = z
  .object({
    isClaimant: z.boolean().optional(),
    reviewed: z.literal(true).optional(),
  })
  .refine((body) => body.isClaimant !== undefined || body.reviewed !== undefined, {
    message: "Aucune modification demandée",
  });

/** Theme validated in the admin: one of the scrutin themes, or null for "no theme". */
export const validateFactcheckThemeSchema = z.object({
  theme: z.enum(SCRUTIN_THEMES).nullable(),
});
