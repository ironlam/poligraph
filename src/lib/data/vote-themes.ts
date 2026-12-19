import { cache } from "react";
import { db } from "@/lib/db";
import type { Prisma, ThemeCategory } from "@/generated/prisma";
import { SCRUTIN_RECENT_FIRST } from "@/lib/votes/scrutin-order";

/** Scrutin counts per theme, all results then adopted only, for the themes listing. */
export function getThemeScrutinCounts() {
  return Promise.all([
    db.scrutin.groupBy({
      by: ["theme"],
      where: { theme: { not: null } },
      _count: true,
    }),
    db.scrutin.groupBy({
      by: ["theme"],
      where: { theme: { not: null }, result: "ADOPTED" },
      _count: true,
    }),
  ]);
}

/**
 * Scrutin counts for the whole theme, split by type AND chamber.
 *
 * Replaces the previous `by: ["type"]` groupBy at the same query cost: the
 * chamber breakdown is what lets the title, the description and the intro name
 * only the chambers this theme actually covers, instead of promising Senate
 * scrutins that may not exist here. React `cache` dedupes the call between
 * generateMetadata and the render of the same request, so metadata adds no query.
 */
export const getThemeTypeChamberCounts = cache(async function getThemeTypeChamberCounts(
  theme: ThemeCategory
) {
  return db.scrutin.groupBy({
    by: ["type", "chamber"],
    where: { theme },
    _count: true,
  });
});

/**
 * One page of a theme's scrutins under the active type tab: the rows, their total, the split by
 * result and the most recent voting date. Four queries in parallel, read on every request.
 */
export function getThemeScrutinListing(
  where: Prisma.ScrutinWhereInput,
  skip: number,
  take: number
) {
  return Promise.all([
    db.scrutin.findMany({
      where,
      orderBy: SCRUTIN_RECENT_FIRST,
      skip,
      take,
      include: {
        // Plan 6: public policy title (shown only when APPROVED + valid).
        policyTitle: {
          select: {
            status: true,
            policyTitle: true,
            policySubtitle: true,
            officialSourceUrl: true,
            proceduralLabel: true,
          },
        },
      },
    }),
    db.scrutin.count({ where }),
    db.scrutin.groupBy({
      by: ["result"],
      where,
      _count: true,
    }),
    db.scrutin.findFirst({
      where,
      orderBy: { votingDate: "desc" },
      select: { votingDate: true },
    }),
  ]);
}
