import { cache } from "react";
import { db } from "@/lib/db";
import type { Prisma, ScrutinType } from "@/generated/prisma";
import { VOTE_RECENT_FIRST } from "@/lib/votes/scrutin-order";
import { getPoliticianVotingStats, getPoliticianVoteTabCounts } from "@/services/vote-stats";
import { getPoliticianLegislatureVotes } from "@/services/politician-legislature-votes";

/** Identity shown at the top of `/politiques/[slug]/votes`. One read per request. */
export const getPoliticianForVotesPage = cache(async function getPoliticianForVotesPage(
  slug: string
) {
  return db.politician.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      fullName: true,
      firstName: true,
      lastName: true,
      photoUrl: true,
      blobPhotoUrl: true,
      civility: true,
      currentParty: true,
      // Current mandates and parliamentary seats, latest first: the page reads the chamber
      // presidency (role), the current seat that scopes the statistics, and otherwise the chamber
      // of the last seat, which the statistics fall back to (getPoliticianVotingStats).
      mandates: {
        where: { OR: [{ isCurrent: true }, { type: { in: ["DEPUTE", "SENATEUR"] } }] },
        select: { role: true, type: true, isCurrent: true, startDate: true, endDate: true },
        orderBy: { startDate: "desc" },
        take: 10,
      },
    },
  });
});

/** One page of a politician's votes under the active tab, with the counts and statistics. */
export async function getPoliticianVotesPage(
  politicianId: string,
  page: number,
  limit: number,
  typeFilter: { type?: ScrutinType; excludeType?: ScrutinType },
  legislature: number | null
) {
  const skip = (page - 1) * limit;

  // Filter the denormalized Vote.scrutinType directly (Issue #377) instead of
  // `scrutin: { type }`, which forced a JOIN on Scrutin for every paginated page.
  const where: Prisma.VoteWhereInput = {
    politicianId,
    ...(typeFilter.type && { scrutinType: typeFilter.type }),
    ...(typeFilter.excludeType && { scrutinType: { not: typeFilter.excludeType } }),
    // Same perimeter as the counts and statistics read from getPoliticianLegislatureVotes.
    ...(legislature !== null && { scrutin: { legislature, chamber: "AN" as const } }),
  };

  // The per-page list is the only query that varies by page/tab, so it stays live.
  // Counts + stats are per-politician (identical across pages/tabs) and come from
  // cached helpers, so navigating pages/tabs no longer re-counts (those counts +
  // the stats groupBy were the dominant DB cost). The active tab's `total` is
  // derived from the cached counts instead of a fresh count query.
  const listQuery = db.vote.findMany({
    where,
    include: {
      scrutin: {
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
      },
    },
    orderBy: VOTE_RECENT_FIRST,
    skip,
    take: limit,
  });

  // With a legislature selected, list, tab counts and statistics all come from the same
  // perimeter. Without one (Sénat, mixed or empty corpus) the career-wide helpers apply.
  const [votes, scoped] = await Promise.all([
    listQuery,
    legislature !== null
      ? getPoliticianLegislatureVotes(politicianId, legislature).then((view) => ({
          stats: view.stats,
          counts: {
            totalAll: view.counts.total,
            amendmentCount: view.counts.amendments,
            nonAmendmentCount: view.counts.nonAmendments,
          },
          perimeter: view.perimeter,
        }))
      : Promise.all([
          getPoliticianVotingStats(politicianId),
          getPoliticianVoteTabCounts(politicianId),
        ]).then(([stats, counts]) => ({ stats, counts, perimeter: null })),
  ]);
  const { stats, counts, perimeter } = scoped;

  const { totalAll, amendmentCount, nonAmendmentCount } = counts;
  const total =
    typeFilter.type === "AMENDEMENT"
      ? amendmentCount
      : typeFilter.excludeType === "AMENDEMENT"
        ? nonAmendmentCount
        : totalAll;

  return {
    votes,
    total,
    totalPages: Math.ceil(total / limit),
    stats,
    perimeter,
    totalAll,
    amendmentCount,
    nonAmendmentCount,
  };
}
