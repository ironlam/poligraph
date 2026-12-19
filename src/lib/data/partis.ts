import { cache } from "react";
import { cacheTag, cacheLife } from "next/cache";
import { Prisma, PoliticalPosition as PoliticalPositionEnum } from "@/generated/prisma";
import { pickEnumValue } from "@/lib/data/enum-guards";
import { db } from "@/lib/db";
import { partyIdsMatching } from "@/lib/search/scopes/parties";
import type { PoliticalPosition } from "@/types";
import {
  getPublicPartySqlWhere,
  PUBLIC_PARTY_WHERE,
  PUBLIC_POLITICIAN_PUBLICATION_STATUS,
  PUBLIC_POLITICIAN_WHERE,
} from "@/lib/api/public-contract";
import {
  ADVERSE_INVOLVEMENTS,
  ADVERSE_JURISDICTION_ORDER,
  getAdverseInvolvementSql,
  getDocumentaryAffairWhere,
  getPublishedAffairSqlWhere,
  getPoliticalFinancingBadgeWhere,
  getProbityConvictionBadgeWhere,
  getPublishedAffairWhere,
} from "@/lib/affairs/public-filters";
import { summarizePartyCounts } from "@/lib/affairs/party-counts";

export const getParty = cache(async function getParty(slug: string) {
  "use cache";
  cacheTag(`party:${slug}`, "parties", "affairs");
  cacheLife("synced");

  const party = await db.party.findFirst({
    where: { slug, ...PUBLIC_PARTY_WHERE },
    include: {
      // Current members
      politicians: {
        where: PUBLIC_POLITICIAN_WHERE,
        orderBy: { fullName: "asc" },
        include: {
          mandates: {
            where: { isCurrent: true },
            take: 1,
          },
          _count: {
            select: {
              affairs: { where: getProbityConvictionBadgeWhere() },
            },
          },
          affairs: {
            where: getPoliticalFinancingBadgeWhere(),
            select: { id: true },
            take: 1,
          },
        },
      },
      // Membership history (for people who were members but aren't currently)
      partyMemberships: {
        where: { politician: PUBLIC_POLITICIAN_WHERE },
        include: {
          politician: true,
        },
        orderBy: { startDate: "desc" },
      },
      // Affairs that happened when politician was in this party
      affairsAtTime: {
        where: {
          ...getPublishedAffairWhere(),
          politician: PUBLIC_POLITICIAN_WHERE,
        },
        include: {
          politician: true,
        },
        orderBy: { verdictDate: "desc" },
      },
      // Party evolution
      predecessor: {
        include: {
          _count: { select: { politicians: { where: PUBLIC_POLITICIAN_WHERE } } },
        },
      },
      successors: { where: PUBLIC_PARTY_WHERE },
      // External IDs
      externalIds: true,
      // Press mentions
      pressMentions: {
        orderBy: { article: { publishedAt: "desc" } },
        take: 5,
        include: {
          article: {
            select: {
              id: true,
              title: true,
              url: true,
              feedSource: true,
              publishedAt: true,
            },
          },
        },
      },
    },
  });
  if (!party) return null;
  // Convert Decimal fields for RSC boundary
  return {
    ...party,
    predecessor:
      party.predecessor && party.predecessor._count.politicians > 0
        ? { ...party.predecessor, _count: undefined }
        : null,
    affairsAtTime: party.affairsAtTime.map((a) => ({
      ...a,
      fineAmount: a.fineAmount != null ? Number(a.fineAmount) : null,
    })),
  };
});

export async function getPartyLeadership(partyId: string, partyName: string) {
  "use cache";
  cacheTag(`party-leadership:${partyId}`, "parties");
  cacheLife("synced");

  return db.mandate.findMany({
    where: {
      type: "PRESIDENT_PARTI",
      OR: [
        { partyId },
        { institution: partyName, partyId: null }, // Fallback for non-migrated data
      ],
      politician: PUBLIC_POLITICIAN_WHERE,
    },
    include: {
      politician: true,
    },
    orderBy: { startDate: "desc" },
  });
}

const PARLIAMENT_SEAT_TYPES = ["DEPUTE", "SENATEUR", "DEPUTE_EUROPEEN"] as const;

export type PartySeatCounts = { deputes: number; senateurs: number; deputesEuropeens: number };

/**
 * Current members of the party sitting in each parliament, counted as people.
 *
 * `getParty` loads one current mandate per member, in no set order, so it cannot answer this: a
 * senator who is also a mayor may come back as a mayor. One count per chamber asks the question
 * directly, and counts a person once whatever the number of mandate rows.
 */
export async function getPartySeatCounts(partyId: string): Promise<PartySeatCounts> {
  "use cache";
  cacheTag(`party-seats:${partyId}`, "parties", "politicians");
  cacheLife("synced");

  const [deputes, senateurs, deputesEuropeens] = await Promise.all(
    PARLIAMENT_SEAT_TYPES.map((type) =>
      db.politician.count({
        where: {
          ...PUBLIC_POLITICIAN_WHERE,
          currentPartyId: partyId,
          mandates: { some: { isCurrent: true, type } },
        },
      })
    )
  );
  return {
    deputes: deputes ?? 0,
    senateurs: senateurs ?? 0,
    deputesEuropeens: deputesEuropeens ?? 0,
  };
}

export async function getPartyRoles(partyId: string) {
  "use cache";
  cacheTag(`party-roles:${partyId}`, "parties");
  cacheLife("synced");

  return db.partyMembership.findMany({
    where: {
      partyId,
      role: { not: "MEMBRE" },
      politician: PUBLIC_POLITICIAN_WHERE,
    },
    include: {
      politician: true,
    },
    orderBy: { startDate: "desc" },
  });
}

// ---------------------------------------------------------------------------
// Parties listing page — types & data functions
// ---------------------------------------------------------------------------

export type SortOption = "members" | "alpha" | "alpha-desc";
export type StatusFilter = "actifs" | "historiques" | "";

/** Tier 1: Core query — accepts free-text search (never cached directly). */
async function queryParties(
  search?: string,
  position?: PoliticalPosition,
  status?: StatusFilter,
  sort: SortOption = "members"
) {
  const conditions: Prisma.PartyWhereInput[] = [];

  if (search) {
    // Shared engine: accents, word order, sigles and usual names (« insoumis »), typos.
    conditions.push({ id: { in: (await partyIdsMatching(search)) ?? [] } });
  }

  // An out-of-enum ?position= is dropped rather than filtered on: Prisma
  // rejects a bad enum with a validation error, which kills the listing.
  const safePosition = pickEnumValue(position, PoliticalPositionEnum);
  if (safePosition) {
    conditions.push({ politicalPosition: safePosition });
  }

  if (status === "actifs") {
    conditions.push({ dissolvedDate: null });
  } else if (status === "historiques") {
    conditions.push({ dissolvedDate: { not: null } });
  }

  const where = {
    ...PUBLIC_PARTY_WHERE,
    ...(conditions.length > 0 && { AND: conditions }),
  };

  const orderBy =
    sort === "alpha"
      ? [{ name: "asc" as const }]
      : sort === "alpha-desc"
        ? [{ name: "desc" as const }]
        : [{ politicians: { _count: "desc" as const } }, { name: "asc" as const }];

  const parties = await db.party.findMany({
    where,
    include: {
      _count: {
        select: {
          politicians: { where: PUBLIC_POLITICIAN_WHERE },
          partyMemberships: { where: { politician: PUBLIC_POLITICIAN_WHERE } },
        },
      },
      // Compteurs du parti : personne mise en cause (DIRECT, jamais un témoin), ordre pénal.
      affairsAtTime: {
        where: {
          // Redondant avec le helper suivant, gardé explicite pour le contrôle MCP-01.
          ...getPublishedAffairWhere(),
          ...getDocumentaryAffairWhere(ADVERSE_INVOLVEMENTS),
          jurisdictionOrder: ADVERSE_JURISDICTION_ORDER,
          politician: PUBLIC_POLITICIAN_WHERE,
        },
        select: { id: true, status: true, involvement: true, jurisdictionOrder: true },
      },
      predecessor: {
        select: {
          shortName: true,
          slug: true,
          _count: { select: { politicians: { where: PUBLIC_POLITICIAN_WHERE } } },
        },
      },
    },
    orderBy,
  });

  return parties
    .filter((p) => p.slug)
    .map((party) => {
      const total = party.affairsAtTime.length;

      return {
        ...party,
        predecessor:
          party.predecessor && party.predecessor._count.politicians > 0
            ? { shortName: party.predecessor.shortName, slug: party.predecessor.slug }
            : null,
        affairCounts: { ...summarizePartyCounts(party.affairsAtTime), total },
        affairsAtTime: undefined,
      };
    });
}

/** Tier 2: Cached path — bounded params only (no free-text). */
async function getPartiesFiltered(
  position?: PoliticalPosition,
  status?: StatusFilter,
  sort: SortOption = "members"
) {
  "use cache";
  cacheTag("parties", "affairs");
  cacheLife("synced");
  return queryParties(undefined, position, status, sort);
}

/** Tier 3: Uncached path — free-text search. */
async function searchParties(
  search: string,
  position?: PoliticalPosition,
  status?: StatusFilter,
  sort: SortOption = "members"
) {
  return queryParties(search, position, status, sort);
}

/** Router — decides cached vs uncached. */
export async function getParties(
  search?: string,
  position?: PoliticalPosition,
  status?: StatusFilter,
  sort: SortOption = "members"
) {
  if (search) {
    return searchParties(search, position, status, sort);
  }
  return getPartiesFiltered(position, status, sort);
}

export async function getPartiesStats() {
  "use cache";
  cacheTag("parties", "affairs");
  cacheLife("synced");

  const [counts] = await db.$queryRaw<
    [{ actifs: bigint; gauche: bigint; centre: bigint; droite: bigint; affaires: bigint }]
  >(Prisma.sql`
    SELECT
      COUNT(*) FILTER (
        WHERE p."dissolvedDate" IS NULL
          AND ${getPublicPartySqlWhere()}
      ) AS actifs,
      COUNT(*) FILTER (
        WHERE p."politicalPosition" IN ('FAR_LEFT', 'LEFT', 'CENTER_LEFT')
          AND p."dissolvedDate" IS NULL
          AND ${getPublicPartySqlWhere()}
      ) AS gauche,
      COUNT(*) FILTER (
        WHERE p."politicalPosition" IN ('CENTER')
          AND p."dissolvedDate" IS NULL
          AND ${getPublicPartySqlWhere()}
      ) AS centre,
      COUNT(*) FILTER (
        WHERE p."politicalPosition" IN ('CENTER_RIGHT', 'RIGHT', 'FAR_RIGHT')
          AND p."dissolvedDate" IS NULL
          AND ${getPublicPartySqlWhere()}
      ) AS droite,
      COUNT(DISTINCT p.id) FILTER (
        WHERE EXISTS (
          SELECT 1 FROM "Affair" a
          WHERE a."partyAtTimeId" = p.id
            AND ${getPublishedAffairSqlWhere()}
            AND EXISTS (
              SELECT 1 FROM "Politician" public_affair_politician
              WHERE public_affair_politician.id = a."politicianId"
                AND public_affair_politician."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS}
            )
            AND ${getAdverseInvolvementSql()}
            AND a."jurisdictionOrder" = ${ADVERSE_JURISDICTION_ORDER}::"JurisdictionOrder"
        )
      ) AS affaires
    FROM "Party" p
    WHERE p.slug IS NOT NULL
      AND ${getPublicPartySqlWhere()}
  `);

  return {
    actifs: Number(counts.actifs),
    gauche: Number(counts.gauche),
    centre: Number(counts.centre),
    droite: Number(counts.droite),
    affaires: Number(counts.affaires),
  };
}

/**
 * Slugs of the party pages prebuilt at build time; the others render on their first request.
 * `Party.slug` is nullable and a slugless party has no URL, so it cannot be a static param: Next
 * rejects `{ slug: null }` and fails the whole build. Same filter as the sitemap and
 * `/affaires/parti/[slug]`.
 */
export async function getPrebuiltPartySlugs(): Promise<string[]> {
  const parties = await db.party.findMany({
    where: PUBLIC_PARTY_WHERE,
    select: { slug: true },
    orderBy: { name: "asc" },
    take: 50,
  });
  return parties.flatMap((p) => (p.slug ? [p.slug] : []));
}
