import { cacheLife, cacheTag } from "next/cache";
import type { FactCheckRating, Prisma } from "@/generated/prisma";
import type { ScrutinTheme } from "@/config/scrutin-themes";
import { getPublicFactCheckWhere } from "@/lib/api/public-contract";
import { db } from "@/lib/db";
import { CONFIRMED_MENTION_WHERE } from "@/lib/factchecks/mention-review";
import { decodeHtmlEntities } from "@/lib/parsing/html-utils";
import { getPresidentialElectionId } from "./politician-candidacy";
import { PUBLIC_TRACKED_PRESIDENTIAL_CANDIDACY_WHERE } from "./presidential-candidacy-policy";

/**
 * The latest fact-checks filed under one theme, for the pages that present that theme (budget and
 * debt, presidential subjects). Only a theme validated in the admin counts: a theme proposed by the
 * classifier alone never puts a fact-check on a page.
 *
 * Two populations, one rule each:
 * - `all`: every public fact-check of the theme;
 * - `candidates`: those whose author is a declared or official presidential candidate, through a
 *   confirmed mention (a last name matched alone waits for review, see `mention-review.ts`).
 */

export type ThemeFactCheckScope = "all" | "candidates";

export interface ThemeFactCheckItem {
  slug: string;
  claimText: string;
  claimant: string | null;
  verdictRating: FactCheckRating;
  source: string;
  publishedAt: Date;
  mentions: Array<{ isClaimant: boolean; politician: { slug: string; fullName: string } }>;
}

export interface ThemeFactChecks {
  total: number;
  items: ThemeFactCheckItem[];
}

const LATEST = 6;
const EMPTY: ThemeFactChecks = { total: 0, items: [] };

async function loadThemeFactChecks(
  theme: ScrutinTheme,
  electionId: string | null
): Promise<ThemeFactChecks> {
  const where: Prisma.FactCheckWhereInput = {
    ...getPublicFactCheckWhere(),
    slug: { not: null },
    theme,
    themeReviewedAt: { not: null },
    ...(electionId !== null && {
      mentions: {
        some: {
          isClaimant: true,
          ...CONFIRMED_MENTION_WHERE,
          politician: {
            candidacies: {
              some: {
                electionId,
                ...PUBLIC_TRACKED_PRESIDENTIAL_CANDIDACY_WHERE,
                status: { in: ["DECLARE", "OFFICIAL"] },
              },
            },
          },
        },
      },
    }),
  };

  const [rows, total] = await Promise.all([
    db.factCheck.findMany({
      where,
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: LATEST,
      select: {
        slug: true,
        claimText: true,
        claimant: true,
        verdictRating: true,
        source: true,
        publishedAt: true,
        mentions: {
          where: { politician: { publicationStatus: "PUBLISHED" } },
          select: { isClaimant: true, politician: { select: { slug: true, fullName: true } } },
        },
      },
    }),
    db.factCheck.count({ where }),
  ]);

  return {
    total,
    items: rows.flatMap((row) =>
      row.slug
        ? [
            {
              ...row,
              slug: row.slug,
              claimText: decodeHtmlEntities(row.claimText),
              claimant: row.claimant ? decodeHtmlEntities(row.claimant) : row.claimant,
            },
          ]
        : []
    ),
  };
}

/** The theme is an enum and the election id is one value: the cache key space stays bounded. */
async function getThemeFactChecksCached(
  theme: ScrutinTheme,
  electionId: string | null
): Promise<ThemeFactChecks> {
  "use cache";
  cacheTag("factchecks");
  if (electionId !== null) cacheTag(`election-candidacies:${electionId}`);
  cacheLife("synced");

  return loadThemeFactChecks(theme, electionId);
}

export async function getThemeFactChecks(
  theme: ScrutinTheme,
  scope: ThemeFactCheckScope
): Promise<ThemeFactChecks> {
  if (scope === "all") return getThemeFactChecksCached(theme, null);
  const electionId = await getPresidentialElectionId();
  if (electionId === null) return EMPTY;
  return getThemeFactChecksCached(theme, electionId);
}
