import { cache } from "react";
import { cacheTag, cacheLife } from "next/cache";
import { Prisma } from "@/generated/prisma";
import { db } from "@/lib/db";
import { primarySurname } from "@/lib/name-matching";
import { latestPossibleDate } from "@/lib/mandates/dates";
import { NATIONAL_MANDATE_TYPES } from "@/config/labels";
import {
  MUNICIPALES_SNAPSHOT_KEYS,
  ParityOutliersSchema,
  ParityBySizeSchema,
  DeptPartyDataSchema,
  parseSnapshot,
} from "@/types/stats-snapshots";
import { computeDepartmentPartyDataLive } from "@/services/sync/compute-municipales-snapshots";
import { nuanceAffichee2026 } from "@/config/nuances-municipales-2026";
import {
  PUBLIC_POLITICIAN_PUBLICATION_STATUS,
  PUBLIC_POLITICIAN_WHERE,
} from "@/lib/api/public-contract";
import { getAdverseAffairWhere } from "@/lib/affairs/public-filters";

// ============================================
// Incumbent maire helper
// ============================================

/** Read the mayor in office immediately before the first round, never today's mayor by default. */
async function getIncumbentMaire(communeId: string, electionId: string, round1Date: Date | null) {
  if (!round1Date) return null;

  const mandates = await db.mandate.findMany({
    where: {
      type: "MAIRE",
      localData: { communeId },
      politician: PUBLIC_POLITICIAN_WHERE,
      startDate: { lt: round1Date },
      OR: [{ endDate: { gte: round1Date } }, { endDate: null, isCurrent: true }],
    },
    // Two rows are enough to detect an ambiguous mandate; never pick an arbitrary incumbent.
    take: 2,
    include: {
      politician: {
        select: {
          slug: true,
          fullName: true,
          photoUrl: true,
          blobPhotoUrl: true,
          lastName: true,
          civility: true,
          currentParty: { select: { shortName: true, color: true } },
        },
      },
      localData: true,
    },
  });

  if (mandates.length !== 1) return null;
  const maireMandate = mandates[0]!;
  // Partial start dates are stored at the beginning of their period. If the last possible
  // day is not before the ballot, the incumbent cannot be established from that date.
  if (
    latestPossibleDate({
      date: maireMandate.startDate,
      precision: maireMandate.startDatePrecision,
    }) >= round1Date
  ) {
    return null;
  }

  // Check if running again: match by lastName in candidacies for this commune.
  // For double surnames (e.g. "Libert Albanel"), also try the primary surname ("Libert")
  // since ballot names are often shorter than the full legal name in the RNE.
  const primary = primarySurname(maireMandate.politician.lastName.toLowerCase());

  const candidacy = await db.candidacy.findFirst({
    where: {
      electionId,
      communeId,
      OR: [
        { candidateName: { contains: maireMandate.politician.lastName, mode: "insensitive" } },
        ...(primary
          ? [
              {
                candidateName: {
                  contains: primary,
                  mode: "insensitive" as const,
                },
              },
            ]
          : []),
      ],
    },
    select: { id: true, listName: true, listPosition: true },
  });

  // Return a shape compatible with IncumbentMaireCard and commune page consumers.
  // civility "Mme"/"M." is mapped to legacy "F"/"M" for gender checks in components.
  const maire = {
    fullName: maireMandate.politician.fullName,
    lastName: maireMandate.politician.lastName,
    slug: maireMandate.politician.slug,
    photoUrl: maireMandate.politician.photoUrl,
    blobPhotoUrl: maireMandate.politician.blobPhotoUrl,
    gender: maireMandate.politician.civility === "Mme" ? "F" : "M",
    mandateStart: maireMandate.startDate,
    firstElectedDate: null as Date | null,
    partyLabel: maireMandate.localData?.partyLabel ?? null,
    party: maireMandate.politician.currentParty,
  };

  return {
    maire,
    isRunningAgain: !!candidacy,
    candidacy,
  };
}

// ============================================
// Shared types
// ============================================

export interface MunicipalesStats {
  totalCandidacies: number;
  totalLists: number;
  totalCommunes: number;
  communesWithCompetition: number;
  communesUncontested: number;
  averageCompetitionIndex: number;
  parityRate: number;
  parityByParty: Record<string, number>;
  nationalPoliticiansCandidates: number;
  mostContestedCommunes: Array<{
    id: string;
    name: string;
    departmentCode: string;
    population: number | null;
    listCount: number;
  }>;
}

// ============================================
// Stats snapshot
// ============================================

export const getMunicipalesStats = cache(async function getMunicipalesStats() {
  const snapshot = await db.statsSnapshot.findUnique({
    where: { key: "municipales-2026" },
  });
  return snapshot?.data as MunicipalesStats | null;
});

export interface ResultatsStats {
  communesDepouillees: number;
  participationMoyenne: number;
  eluesT1: number;
  auSecondTour: number;
}

export const getResultatsStats = cache(async function getResultatsStats() {
  const snapshot = await db.statsSnapshot.findUnique({
    where: { key: "municipales-2026-resultats" },
  });
  return snapshot?.data as ResultatsStats | null;
});

// ============================================
// Resultats listing (communes with T1 results)
// ============================================

export interface CommuneResultRow {
  id: string;
  name: string;
  departmentCode: string;
  population: number | null;
  participationRate: number;
  topListName: string | null;
  topLeaderName: string | null;
  topPct: number | null;
  topVotes: number | null;
  hasElected: boolean;
  hasT2: boolean;
  listCount: number;
}

export async function getResultatsListing(options: {
  page?: number;
  pageSize?: number;
  dept?: string;
  electedOnly?: boolean;
}) {
  "use cache";
  cacheTag("elections");
  cacheLife("synced");

  const page = options.page ?? 1;
  const pageSize = options.pageSize ?? 50;
  const offset = (page - 1) * pageSize;

  const election = await db.election.findUnique({
    where: { slug: "municipales-2026" },
    select: { id: true, round2Date: true },
  });
  if (!election) return null;

  const deptFilter = options.dept
    ? Prisma.sql`AND co."departmentCode" = ${options.dept}`
    : Prisma.empty;
  const electedFilter = options.electedOnly
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM "Candidacy" ce WHERE ce."communeId" = co.id AND ce."electionId" = ${election.id} AND ce."isElected" = true)`
    : Prisma.empty;

  const communes = await db.$queryRaw<CommuneResultRow[]>(Prisma.sql`
    SELECT
      co.id,
      co.name,
      co."departmentCode",
      co.population,
      COALESCE(cer2."participationRate", cer1."participationRate")::float AS "participationRate",
      top_list."listName" AS "topListName",
      top_list."leaderName" AS "topLeaderName",
      COALESCE(top_list."round2Pct", top_list."round1Pct")::float AS "topPct",
      COALESCE(top_list."round2Votes", top_list."round1Votes")::int AS "topVotes",
      COALESCE(top_list."isElected", false) AS "hasElected",
      (top_list."round2Pct" IS NOT NULL) AS "hasT2",
      (SELECT COUNT(DISTINCT c2."listName")::int FROM "Candidacy" c2 WHERE c2."communeId" = co.id AND c2."electionId" = ${election.id}) AS "listCount"
    FROM "Commune" co
    INNER JOIN "CommuneElectionRound" cer1
      ON cer1."communeId" = co.id AND cer1."electionId" = ${election.id} AND cer1.round = 1
    LEFT JOIN "CommuneElectionRound" cer2
      ON cer2."communeId" = co.id AND cer2."electionId" = ${election.id} AND cer2.round = 2
    LEFT JOIN LATERAL (
      SELECT c."listName", c."round1Pct", c."round1Votes", c."round2Pct", c."round2Votes", c."isElected",
             STRING_AGG(CASE WHEN c."listPosition" = 1 THEN c."candidateName" END, ', ') AS "leaderName"
      FROM "Candidacy" c
      WHERE c."communeId" = co.id AND c."electionId" = ${election.id} AND c."round1Pct" IS NOT NULL
      GROUP BY c."listName", c."round1Pct", c."round1Votes", c."round2Pct", c."round2Votes", c."isElected"
      ORDER BY COALESCE(c."round2Pct", c."round1Pct") DESC
      LIMIT 1
    ) top_list ON true
    WHERE 1=1 ${deptFilter} ${electedFilter}
    ORDER BY
      co.population DESC NULLS LAST
    LIMIT ${pageSize} OFFSET ${offset}
  `);

  const [{ total }] = await db.$queryRaw<[{ total: number }]>(Prisma.sql`
    SELECT COUNT(*)::int AS total
    FROM "Commune" co
    INNER JOIN "CommuneElectionRound" cer
      ON cer."communeId" = co.id AND cer."electionId" = ${election.id} AND cer.round = 1
    WHERE 1=1 ${deptFilter} ${electedFilter}
  `);

  return {
    communes,
    total,
    totalPages: Math.ceil(total / pageSize),
    round2Date: election.round2Date,
  };
}

export const getCommune = cache(async function getCommune(inseeCode: string) {
  // Get commune
  const commune = await db.commune.findUnique({
    where: { id: inseeCode },
  });

  if (!commune) return null;

  // Get election for municipales 2026 (sequential: these reads do not need to race for pool slots)
  const election = await db.election.findUnique({
    where: { slug: "municipales-2026" },
    select: { id: true, round1Date: true, round2Date: true },
  });

  if (!election) {
    return {
      ...commune,
      electionId: null,
      round1Date: null,
      round2Date: null,
      lists: [] as never[],
      incumbentMaire: null,
      hasResults: false,
      hasT2Results: false,
      participation: null,
      participationT1: null,
      stats: {
        listCount: 0,
        candidateCount: 0,
        femaleRate: 0,
        nationalPoliticiansCount: 0,
      },
    };
  }

  // Get all candidacies for this commune in this election, with candidate + politician data.
  // Unbounded by design (see ALLOWED_UNBOUNDED in candidacy-read-bounds.test.ts): the fiche
  // commune must show every candidacy of that one commune, and a take would silently drop some.
  const candidacies = await db.candidacy.findMany({
    where: {
      electionId: election.id,
      communeId: inseeCode,
      OR: [{ politicianId: null }, { politician: PUBLIC_POLITICIAN_WHERE }],
    },
    include: {
      candidate: true,
      politician: {
        select: {
          id: true,
          slug: true,
          fullName: true,
          photoUrl: true,
          blobPhotoUrl: true,
          currentParty: { select: { shortName: true, color: true } },
          mandates: {
            where: { isCurrent: true },
            select: { type: true },
          },
        },
      },
    },
    orderBy: [{ listName: "asc" }, { listPosition: "asc" }],
  });

  // After candidacies fetch, load public auxiliary data for linked politicians.
  const politicianIds = candidacies
    .filter((c) => c.politicianId != null)
    .map((c) => c.politicianId!);

  const affairsCountMap = new Map<string, number>();

  if (politicianIds.length > 0) {
    // Count adverse affairs per politician: a witness, victim or mention is not counted
    // next to a candidate's name.
    const affairsCounts = await db.affair.groupBy({
      by: ["politicianId"],
      where: {
        ...getAdverseAffairWhere(),
        politician: PUBLIC_POLITICIAN_WHERE,
        politicianId: { in: politicianIds },
      },
      _count: true,
    });
    for (const a of affairsCounts) {
      affairsCountMap.set(a.politicianId, a._count);
    }
  }

  // Fetch incumbent maire (sequential: these reads do not need to race for pool slots)
  const incumbentMaire = await getIncumbentMaire(inseeCode, election.id, election.round1Date);

  // Fetch municipal-election participation (T2 if available, otherwise T1).
  const communeRounds = await db.communeElectionRound.findMany({
    where: { communeId: inseeCode, electionId: election.id },
    orderBy: { round: "desc" },
  });
  const communeRoundT2 = communeRounds.find((r) => r.round === 2);
  const communeRoundT1 = communeRounds.find((r) => r.round === 1);
  const latestRound = communeRoundT2 ?? communeRoundT1 ?? null;

  // Group candidacies by list
  type EnrichedCandidacy = (typeof candidacies)[number] & {
    participationRate?: number | null;
    affairsCount?: number;
  };

  const listsMap = new Map<string, EnrichedCandidacy[]>();
  for (const c of candidacies) {
    const key = c.listName || "Sans liste";
    const list = listsMap.get(key) || [];
    const enriched: EnrichedCandidacy = {
      ...c,
      // Historical participation rows are unversioned and cannot be reused safely here.
      participationRate: null,
      affairsCount: c.politicianId ? (affairsCountMap.get(c.politicianId) ?? 0) : 0,
    };
    list.push(enriched);
    listsMap.set(key, list);
  }

  // Only for named lists missing their rank-one row after the public profile filter: read the
  // public ballot name, not the hidden profile. This mirrors Territoires' list publication gate.
  // Never promote the next visible candidate to head of list. A commune normally needs no
  // additional read; if the bounded fallback is ambiguous, leave the head unestablished.
  const missingHeadNames = Array.from(listsMap.values())
    .filter((members) => !members.some((m) => m.listPosition === 1))
    .map((members) => members[0]?.listName)
    .filter((name): name is string => !!name);
  const officialHeads = new Map<
    string,
    { candidateName: string; nuanceCode: string | null } | null
  >();
  if (missingHeadNames.length > 0) {
    const rows = await db.candidacy.findMany({
      where: {
        electionId: election.id,
        communeId: inseeCode,
        listPosition: 1,
        listName: { in: missingHeadNames },
        OR: [{ electoralListId: null }, { electoralList: { publicationStatus: "PUBLISHED" } }],
      },
      select: { listName: true, candidateName: true, nuanceCode: true },
      take: 51,
    });
    if (rows.length < 51) {
      for (const row of rows) {
        if (!row.listName) continue;
        officialHeads.set(row.listName, officialHeads.has(row.listName) ? null : row);
      }
    }
  }

  // Detect if results are available
  const hasResults = candidacies.some((c) => c.round1Votes !== null);

  const lists = Array.from(listsMap.entries())
    .map(([name, members]) => {
      // Results are per-list: all members share the same values
      const firstWithResults = members.find((m) => m.round1Votes !== null);
      // Convert Decimal fields to Number to cross RSC→Client boundary
      const sanitizedMembers = members.map((m) => ({
        ...m,
        round1Pct: m.round1Pct != null ? Number(m.round1Pct) : null,
        round2Pct: m.round2Pct != null ? Number(m.round2Pct) : null,
      }));
      const listName = members[0]?.listName;
      const publicHeads = listName ? sanitizedMembers.filter((m) => m.listPosition === 1) : [];
      const publicHead = publicHeads.length === 1 ? publicHeads[0] : null;
      const officialHead = listName ? officialHeads.get(listName) : null;
      return {
        name,
        // The official nuance lives on the head of the list (Candidacy.nuanceCode). partyLabel went
        // through NUANCE_POLITIQUE_MAPPING and named parties the grid does not name.
        nuance: nuanceAffichee2026(publicHead?.nuanceCode ?? officialHead?.nuanceCode),
        candidateCount: members.length,
        femaleCount: members.filter((m) => m.candidate?.gender === "F").length,
        teteDeListe: {
          candidateName: publicHead?.candidateName ?? officialHead?.candidateName ?? null,
          politician: publicHead?.politician ?? null,
        },
        members: sanitizedMembers,
        // Results (null if not yet imported)
        round1Pct: firstWithResults?.round1Pct ? Number(firstWithResults.round1Pct) : null,
        round1Votes: firstWithResults?.round1Votes ?? null,
        round1Qualified: firstWithResults?.round1Qualified ?? null,
        round2Pct: firstWithResults?.round2Pct ? Number(firstWithResults.round2Pct) : null,
        round2Votes: firstWithResults?.round2Votes ?? null,
        isElected: firstWithResults?.isElected ?? false,
      };
    })
    // Sort by score DESC when results exist, otherwise keep original order
    .sort((a, b) => {
      if (!hasResults) return 0;
      return (b.round1Pct ?? -1) - (a.round1Pct ?? -1);
    });

  // "Sans liste" above is a display bucket, not a list. Under 1000 inhabitants the ballot is
  // plurinominal: candidates stand individually and there is no list to count. Counting only
  // named lists is also what every SQL path already does, COUNT(DISTINCT "listName") skipping
  // NULL, so the fiche, its OG card, the listing badge and the snapshots now answer the same
  // question. filter(Boolean) mirrors that skip exactly on the data we hold: no listName is an
  // empty string, and the two blank ones in 2020 count as named on both sides.
  const namedListCount = new Set(candidacies.map((c) => c.listName).filter(Boolean)).size;

  const totalCandidates = candidacies.length;
  const femaleCount = candidacies.filter((c) => c.candidate?.gender === "F").length;
  const femaleRate = totalCandidates > 0 ? femaleCount / totalCandidates : 0;
  const nationalMandateSet = new Set<string>(NATIONAL_MANDATE_TYPES);
  const nationalPoliticiansCount = candidacies.filter(
    (c) => c.politician?.mandates?.some((m) => nationalMandateSet.has(m.type)) ?? false
  ).length;

  return {
    ...commune,
    electionId: election.id,
    round1Date: election.round1Date,
    round2Date: election.round2Date ?? null,
    lists,
    incumbentMaire,
    hasResults,
    hasT2Results: candidacies.some((c) => c.round2Votes !== null),
    participation: latestRound
      ? {
          round: latestRound.round,
          registeredVoters: latestRound.registeredVoters ?? 0,
          actualVoters: latestRound.actualVoters ?? 0,
          participationRate: Number(latestRound.participationRate ?? 0),
        }
      : null,
    participationT1: communeRoundT1
      ? {
          registeredVoters: communeRoundT1.registeredVoters ?? 0,
          actualVoters: communeRoundT1.actualVoters ?? 0,
          participationRate: Number(communeRoundT1.participationRate ?? 0),
        }
      : null,
    stats: {
      listCount: namedListCount,
      candidateCount: totalCandidates,
      femaleRate,
      nationalPoliticiansCount,
    },
  };
});

export async function getDepartmentPartyData() {
  "use cache";
  cacheTag("elections-municipales-2026");
  cacheLife("synced");

  const snapshot = await db.statsSnapshot.findUnique({
    where: { key: MUNICIPALES_SNAPSHOT_KEYS.deptParty },
  });
  if (snapshot) {
    return parseSnapshot(DeptPartyDataSchema, snapshot.data);
  }

  // Fallback: snapshot missing (cron hasn't run yet, or one-off inspection)
  const election = await db.election.findUnique({
    where: { slug: "municipales-2026" },
    select: { id: true },
  });
  if (!election) return [];
  return computeDepartmentPartyDataLive(election.id);
}

export const getParityBySize = cache(async function getParityBySize() {
  "use cache";
  cacheTag("elections-municipales-2026");
  cacheLife("synced");

  const snapshot = await db.statsSnapshot.findUnique({
    where: { key: MUNICIPALES_SNAPSHOT_KEYS.parityBySize },
  });
  if (snapshot) {
    return parseSnapshot(ParityBySizeSchema, snapshot.data);
  }

  // Snapshot missing (cold start / failed sync): return empty rather than
  // scanning ~1.28M Candidacy rows in the request path. The daily sync step
  // compute-municipales-snapshots recomputes it.
  // eslint-disable-next-line no-console -- deliberate ops signal (missing snapshot)
  console.warn("[municipales] parityBySize snapshot missing — returning empty");
  return [];
});

export const getCumulCandidates = cache(async function getCumulCandidates() {
  "use cache";
  cacheTag("elections-municipales-2026");
  cacheLife("synced");

  const election = await db.election.findUnique({
    where: { slug: "municipales-2026" },
    select: { id: true },
  });
  if (!election) return [];

  // Get candidacies with linked politicians who have active national mandates.
  // Unbounded by design (see ALLOWED_UNBOUNDED in candidacy-read-bounds.test.ts): the page
  // computes stats over and renders every cumulard, and a take would silently drop some.
  const candidacies = await db.candidacy.findMany({
    where: {
      electionId: election.id,
      politicianId: { not: null },
      politician: {
        ...PUBLIC_POLITICIAN_WHERE,
        mandates: {
          some: {
            isCurrent: true,
            type: { in: NATIONAL_MANDATE_TYPES },
          },
        },
      },
    },
    select: {
      id: true,
      candidateName: true,
      listName: true,
      listPosition: true,
      communeId: true,
      commune: { select: { name: true, departmentCode: true } },
      politician: {
        select: {
          id: true,
          slug: true,
          fullName: true,
          photoUrl: true,
          blobPhotoUrl: true,
          currentParty: { select: { shortName: true, color: true } },
          mandates: {
            where: { isCurrent: true },
            select: { type: true },
          },
        },
      },
    },
    orderBy: { candidateName: "asc" },
  });

  // Deduplicate by politician: keep only the best candidacy per politician
  // (tête de liste / lowest position, then first alphabetically)
  const byPolitician = new Map<string, (typeof candidacies)[number]>();
  for (const c of candidacies) {
    const pid = c.politician?.id;
    if (!pid) continue;
    const existing = byPolitician.get(pid);
    if (!existing || (c.listPosition ?? Infinity) < (existing.listPosition ?? Infinity)) {
      byPolitician.set(pid, c);
    }
  }

  return [...byPolitician.values()].sort((a, b) =>
    (a.politician?.fullName ?? a.candidateName).localeCompare(
      b.politician?.fullName ?? b.candidateName,
      "fr"
    )
  );
});

export const getParityOutliers = cache(async function getParityOutliers() {
  "use cache";
  cacheTag("elections-municipales-2026");
  cacheLife("synced");

  const snapshot = await db.statsSnapshot.findUnique({
    where: { key: MUNICIPALES_SNAPSHOT_KEYS.parityOutliers },
  });
  if (snapshot) {
    return parseSnapshot(ParityOutliersSchema, snapshot.data);
  }

  // Snapshot missing (cold start / failed sync): return empty rather than
  // scanning ~1.28M Candidacy rows in the request path. The daily sync step
  // compute-municipales-snapshots recomputes it.
  // eslint-disable-next-line no-console -- deliberate ops signal (missing snapshot)
  console.warn("[municipales] parityOutliers snapshot missing — returning empty");
  return { best: [], worst: [] };
});

// ============================================
// Department intermediate page
// ============================================

export async function getDepartmentMunicipales(
  departmentCode: string,
  page: number = 1,
  pageSize: number = 50
) {
  "use cache";
  cacheTag("elections");
  cacheLife("synced");

  const election = await db.election.findUnique({
    where: { slug: "municipales-2026" },
    select: { id: true },
  });
  if (!election) return null;

  const offset = (page - 1) * pageSize;

  // Communes with list counts + candidate counts + results, sorted by most contested
  const communes = await db.$queryRaw<
    Array<{
      id: string;
      name: string;
      population: number | null;
      listCount: number;
      candidateCount: number;
      maireName: string | null;
      maireGender: string | null;
      topPct: number | null;
      hasElected: boolean;
      winnerListName: string | null;
      winnerPct: number | null;
    }>
  >(Prisma.sql`
    SELECT
      co.id,
      co.name,
      co.population,
      COUNT(DISTINCT c."listName")::int AS "listCount",
      COUNT(c.id)::int AS "candidateCount",
      maire."maireName",
      maire."maireGender",
      MAX(c."round1Pct")::float AS "topPct",
      MAX(c."isElected"::int)::boolean AS "hasElected",
      MAX(CASE WHEN c."isElected" THEN c."listName" END) AS "winnerListName",
      MAX(CASE WHEN c."isElected" THEN c."round1Pct" END)::float AS "winnerPct"
    FROM "Commune" co
    INNER JOIN "Candidacy" c ON c."communeId" = co.id AND c."electionId" = ${election.id}
    -- MandateLocal is what keys a mandate to a commune. Joining "Mandate" on its
    -- own flags multiplied every commune row by every current MAIRE in France.
    -- LIMIT 1 because no constraint enforces one current MAIRE per commune, and a
    -- duplicate would push another commune off this paginated page.
    LEFT JOIN LATERAL (
      SELECT p."fullName" AS "maireName", p.civility AS "maireGender"
      FROM "MandateLocal" ml
      INNER JOIN "Mandate" m
        ON m.id = ml."mandateId" AND m."isCurrent" = true AND m.type = 'MAIRE'
      LEFT JOIN "Politician" p ON p.id = m."politicianId"
      WHERE ml."communeId" = co.id
      ORDER BY m."startDate" DESC NULLS LAST, m.id
      LIMIT 1
    ) maire ON true
    WHERE co."departmentCode" = ${departmentCode}
    GROUP BY co.id, co.name, co.population, maire."maireName", maire."maireGender"
    HAVING COUNT(DISTINCT c."listName") > 0
    ORDER BY
      MAX(c."round1Votes") IS NOT NULL DESC,
      COUNT(DISTINCT c."listName") DESC,
      co.population DESC NULLS LAST
    LIMIT ${pageSize} OFFSET ${offset}
  `);

  // Total communes with at least 1 list for pagination
  const [{ total }] = await db.$queryRaw<[{ total: number }]>(Prisma.sql`
    SELECT COUNT(*)::int AS total
    FROM (
      SELECT co.id
      FROM "Commune" co
      INNER JOIN "Candidacy" c ON c."communeId" = co.id AND c."electionId" = ${election.id}
      WHERE co."departmentCode" = ${departmentCode}
      GROUP BY co.id
      HAVING COUNT(DISTINCT c."listName") > 0
    ) sub
  `);

  // Department-level aggregate stats
  const [rawStats] = await db.$queryRaw<
    [{ totalCommunes: number; totalLists: number; avgCompetition: number; parityRate: number }]
  >(Prisma.sql`
    SELECT
      dept.total_communes::int AS "totalCommunes",
      dept.total_lists::int AS "totalLists",
      ROUND(dept.avg_competition, 2)::float AS "avgCompetition",
      parity.female_rate::float AS "parityRate"
    FROM (
      SELECT
        COUNT(DISTINCT co.id) AS total_communes,
        COUNT(DISTINCT c."listName") AS total_lists,
        AVG(sub.list_count) AS avg_competition
      FROM "Commune" co
      INNER JOIN "Candidacy" c ON c."communeId" = co.id AND c."electionId" = ${election.id}
      INNER JOIN (
        SELECT c2."communeId", COUNT(DISTINCT c2."listName") AS list_count
        FROM "Candidacy" c2
        INNER JOIN "Commune" co2 ON c2."communeId" = co2.id
        WHERE c2."electionId" = ${election.id} AND co2."departmentCode" = ${departmentCode}
        GROUP BY c2."communeId"
      ) sub ON sub."communeId" = co.id
      WHERE co."departmentCode" = ${departmentCode}
    ) dept,
    (
      SELECT
        CASE WHEN COUNT(*) = 0 THEN 0
        ELSE COUNT(*) FILTER (WHERE ca.gender = 'F')::float / COUNT(*)::float
        END AS female_rate
      FROM "Candidacy" c
      INNER JOIN "Commune" co ON c."communeId" = co.id
      INNER JOIN "Candidate" ca ON c."candidateId" = ca.id
      WHERE c."electionId" = ${election.id}
        AND co."departmentCode" = ${departmentCode}
        AND ca.gender IS NOT NULL
    ) parity
  `);

  const stats = rawStats ?? {
    totalCommunes: 0,
    totalLists: 0,
    avgCompetition: 0,
    parityRate: 0,
  };

  // Department participation (from CommuneElectionRound)
  const [deptParticipation] = await db.$queryRaw<
    [{ communesDepouillees: number; avgParticipation: number | null }]
  >(Prisma.sql`
    SELECT
      COUNT(*)::int AS "communesDepouillees",
      ROUND(AVG(cer."participationRate"), 2)::float AS "avgParticipation"
    FROM "CommuneElectionRound" cer
    INNER JOIN "Commune" co ON cer."communeId" = co.id
    WHERE cer."electionId" = ${election.id}
      AND cer.round = 1
      AND co."departmentCode" = ${departmentCode}
  `);

  return {
    communes,
    total,
    totalPages: Math.ceil(total / pageSize),
    stats,
    participation: deptParticipation ?? null,
  };
}

// ============================================
// Maires listing + stats
// ============================================

export interface MaireStats {
  total: number;
  femaleRate: number;
  withParty: number;
  withNationalMandate: number;
  partyDistribution: Array<{ shortName: string; color: string | null; count: number }>;
  mandateDistribution: Array<{ bracket: string; count: number }>;
}

/** Aggregated stats for all current maires — cached with tag */
export async function getMaireStats(): Promise<MaireStats> {
  "use cache";
  cacheTag("maires-stats", "elections");
  cacheLife("synced");

  const [counts] = await db.$queryRaw<
    [{ total: number; female: number; with_party: number; with_national_mandate: number }]
  >(Prisma.sql`
    SELECT
      COUNT(*)::int as total,
      COUNT(*) FILTER (WHERE p.civility = 'Mme')::int as female,
      COUNT(*) FILTER (WHERE p."currentPartyId" IS NOT NULL)::int as with_party,
      COUNT(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM "Mandate" m2
        WHERE m2."politicianId" = m."politicianId"
          AND m2."isCurrent" = true
          AND m2.type IN ('DEPUTE', 'SENATEUR', 'DEPUTE_EUROPEEN', 'MINISTRE', 'SECRETAIRE_ETAT', 'PREMIER_MINISTRE', 'PRESIDENT_REPUBLIQUE')
          AND m2.id != m.id
      ))::int as with_national_mandate
    FROM "Mandate" m
    JOIN "MandateLocal" ml ON ml."mandateId" = m.id
    JOIN "Politician" p ON p.id = m."politicianId"
    WHERE m.type = 'MAIRE'
      AND m."isCurrent" = true
      AND p."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS}
  `);

  const partyDistribution = await db.$queryRaw<
    Array<{ shortName: string; color: string | null; count: number }>
  >(Prisma.sql`
    SELECT pa."shortName", pa.color, COUNT(*)::int as count
    FROM "Mandate" m
    JOIN "MandateLocal" ml ON ml."mandateId" = m.id
    JOIN "Politician" p ON p.id = m."politicianId"
    JOIN "Party" pa ON pa.id = p."currentPartyId"
    WHERE m.type = 'MAIRE'
      AND m."isCurrent" = true
      AND p."currentPartyId" IS NOT NULL
      AND p."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS}
    GROUP BY pa."shortName", pa.color
    ORDER BY count DESC
    LIMIT 15
  `);

  const mandateDistribution = await db.$queryRaw<
    Array<{ bracket: string; count: number }>
  >(Prisma.sql`
    SELECT
      CASE
        WHEN ml."functionStart" >= '2024-01-01' THEN 'Depuis 2024'
        WHEN ml."functionStart" >= '2020-01-01' THEN 'Depuis 2020'
        WHEN ml."functionStart" >= '2014-01-01' THEN 'Depuis 2014'
        WHEN ml."functionStart" IS NOT NULL THEN 'Avant 2014'
        ELSE 'Non renseigné'
      END as bracket,
      COUNT(*)::int as count
    FROM "Mandate" m
    JOIN "MandateLocal" ml ON ml."mandateId" = m.id
    JOIN "Politician" p ON p.id = m."politicianId"
    WHERE m.type = 'MAIRE'
      AND m."isCurrent" = true
      AND p."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS}
    GROUP BY bracket
    ORDER BY MIN(COALESCE(ml."functionStart", '1900-01-01'))
  `);

  return {
    total: counts.total,
    femaleRate: counts.total > 0 ? counts.female / counts.total : 0,
    withParty: counts.with_party,
    withNationalMandate: counts.with_national_mandate,
    partyDistribution,
    mandateDistribution,
  };
}

/** Core query for maires listing — used by both cached and uncached paths */
async function queryMaires(
  search?: string,
  departmentCode?: string,
  partyId?: string,
  gender?: string,
  page = 1
) {
  const limit = 50;
  const skip = (page - 1) * limit;

  const where: Prisma.MandateWhereInput = {
    type: "MAIRE",
    isCurrent: true,
    ...(departmentCode ? { departmentCode } : {}),
    politician: {
      ...PUBLIC_POLITICIAN_WHERE,
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" as const } },
              { lastName: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(partyId ? { currentPartyId: partyId } : {}),
      ...(gender ? { civility: gender === "F" ? "Mme" : "M." } : {}),
    },
  };

  const [mandates, total] = await Promise.all([
    db.mandate.findMany({
      where,
      include: {
        politician: {
          select: {
            slug: true,
            fullName: true,
            firstName: true,
            lastName: true,
            civility: true,
            photoUrl: true,
            blobPhotoUrl: true,
            birthDate: true,
            currentParty: { select: { shortName: true, color: true, slug: true } },
          },
        },
        localData: {
          include: {
            commune: { select: { name: true, departmentCode: true, population: true } },
          },
        },
      },
      orderBy: { politician: { lastName: "asc" } },
      skip,
      take: limit,
    }),
    db.mandate.count({ where }),
  ]);

  // Normalize to a flat shape compatible with MaireCard.
  // civility "Mme"/"M." is mapped to legacy "F"/"M" gender values.
  const maires = mandates.map((m) => ({
    id: m.id,
    fullName: m.politician.fullName,
    slug: m.politician.slug,
    photoUrl: m.politician.photoUrl,
    blobPhotoUrl: m.politician.blobPhotoUrl,
    gender: m.politician.civility === "Mme" ? "F" : "M",
    departmentCode: m.departmentCode ?? m.localData?.commune?.departmentCode ?? "",
    functionStart: m.localData?.functionStart ?? null,
    firstElectedDate: null as Date | null,
    mandateStart: m.startDate,
    party: m.politician.currentParty,
    commune: m.localData?.commune ?? null,
  }));

  return {
    maires,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

/** Cached path — bounded key space (enums + page, no free-text) */
export async function getMairesFiltered(
  departmentCode?: string,
  partyId?: string,
  gender?: string,
  page = 1
) {
  "use cache";
  cacheTag("maires-listing", "elections");
  cacheLife("synced");
  return queryMaires(undefined, departmentCode, partyId, gender, page);
}

/** Uncached path — free-text search */
export async function searchMaires(
  search: string,
  departmentCode?: string,
  partyId?: string,
  gender?: string,
  page = 1
) {
  return queryMaires(search, departmentCode, partyId, gender, page);
}

/** Router: cached when no search, uncached when searching */
export async function getMaires(
  search?: string,
  departmentCode?: string,
  partyId?: string,
  gender?: string,
  page = 1
) {
  if (search) {
    return searchMaires(search, departmentCode, partyId, gender, page);
  }
  return getMairesFiltered(departmentCode, partyId, gender, page);
}

/** Get parties that have at least one maire (for filter dropdown) */
export async function getMaireParties() {
  "use cache";
  cacheTag("maires-listing", "elections");
  cacheLife("synced");

  return db.$queryRaw<Array<{ id: string; shortName: string; color: string | null }>>(
    Prisma.sql`
      SELECT DISTINCT pa.id, pa."shortName", pa.color
      FROM "Party" pa
      JOIN "Politician" p ON p."currentPartyId" = pa.id
      JOIN "Mandate" m ON m."politicianId" = p.id AND m.type = 'MAIRE' AND m."isCurrent" = true
      JOIN "MandateLocal" ml ON ml."mandateId" = m.id
      WHERE p."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS}
      ORDER BY pa."shortName" ASC
    `
  );
}

// ============================================
// Municipales 2020 — Historical data
// ============================================

export interface Historique2020 {
  participationT1: number;
  registeredVoters: number;
  winningList: {
    name: string;
    nuance: string | null;
    pct: number;
    seatsWon: number | null;
  };
  /**
   * Declared lists only. Zero on a plurinominal ballot, where `candidateCount` carries the figure.
   *
   * Was a raw candidacy count, so a village of nine candidates announced nine lists. Issue #941.
   */
  totalLists: number;
  candidateCount: number;
  hadSecondRound: boolean;
  participationT2: number | null;
  electedMayor: { fullName: string; gender: string | null } | null;
}

export const getCommuneHistorique2020 = cache(async function getCommuneHistorique2020(
  inseeCode: string
): Promise<Historique2020 | null> {
  // 1. Find election
  const election = await db.election.findUnique({
    where: { slug: "municipales-2020" },
    select: { id: true },
  });
  if (!election) return null;

  // 2. Candidacies gate the block: no candidacy, no history to show.
  const candidateCount = await db.candidacy.count({
    where: { electionId: election.id, communeId: inseeCode },
  });
  if (candidateCount === 0) return null;

  // Declared lists are a different question, and the one the "Listes" figure answers.
  const namedLists = await db.candidacy.findMany({
    where: { electionId: election.id, communeId: inseeCode, listName: { not: null } },
    select: { listName: true },
    distinct: ["listName"],
  });

  // 3. Find winning list — order by isElected desc, then round1Pct desc
  const topList = await db.candidacy.findFirst({
    where: { electionId: election.id, communeId: inseeCode },
    orderBy: [{ isElected: "desc" }, { round1Pct: "desc" }],
    select: {
      candidateName: true,
      listName: true,
      partyLabel: true,
      round1Pct: true,
      round1Qualified: true,
      isElected: true,
    },
  });
  if (!topList) return null;

  // 4. Check if T2 occurred for this commune
  const t2Count = await db.candidacy.count({
    where: {
      electionId: election.id,
      communeId: inseeCode,
      round2Votes: { not: null },
    },
  });
  const hadSecondRound = t2Count > 0;

  // 5. Get T1 participation from ElectionRound (national level)
  const round1 = await db.electionRound.findUnique({
    where: { electionId_round: { electionId: election.id, round: 1 } },
    select: { participationRate: true, registeredVoters: true },
  });

  // 6. Get T2 participation if applicable
  let participationT2: number | null = null;
  if (hadSecondRound) {
    const round2 = await db.electionRound.findUnique({
      where: { electionId_round: { electionId: election.id, round: 2 } },
      select: { participationRate: true },
    });
    participationT2 = round2?.participationRate ? Number(round2.participationRate) : null;
  }

  // 7. Find elected mayor
  const electedMayor = await db.candidacy.findFirst({
    where: {
      electionId: election.id,
      communeId: inseeCode,
      isElected: true,
    },
    orderBy: { round1Pct: "desc" },
    select: { candidateName: true },
  });

  return {
    participationT1: round1?.participationRate ? Number(round1.participationRate) : 0,
    registeredVoters: round1?.registeredVoters ?? 0,
    winningList: {
      name: topList.listName ?? topList.candidateName,
      nuance: topList.partyLabel,
      pct: topList.round1Pct ? Number(topList.round1Pct) : 0,
      seatsWon: null,
    },
    totalLists: namedLists.length,
    candidateCount,
    hadSecondRound,
    participationT2,
    electedMayor: electedMayor ? { fullName: electedMayor.candidateName, gender: null } : null,
  };
});

// ============================================
// Municipales 2014 - Historical data
// ============================================

export interface Historique2014 {
  participationT1: number;
  registeredVoters: number;
  winningList: {
    name: string;
    nuance: string | null;
    pct: number;
    seatsWon: number | null;
  };
  totalLists: number;
  hadSecondRound: boolean;
  participationT2: number | null;
  electedMayor: { fullName: string; gender: string | null } | null;
}

export const getCommuneHistorique2014 = cache(async function getCommuneHistorique2014(
  inseeCode: string
): Promise<Historique2014 | null> {
  const election = await db.election.findUnique({
    where: { slug: "municipales-2014" },
    select: { id: true },
  });
  if (!election) return null;

  const listCount = await db.candidacy.count({
    where: { electionId: election.id, communeId: inseeCode },
  });
  if (listCount === 0) return null;

  const topList = await db.candidacy.findFirst({
    where: { electionId: election.id, communeId: inseeCode },
    orderBy: [{ isElected: "desc" }, { round1Pct: "desc" }],
    select: {
      candidateName: true,
      listName: true,
      partyLabel: true,
      round1Pct: true,
      isElected: true,
    },
  });
  if (!topList) return null;

  const t2Count = await db.candidacy.count({
    where: {
      electionId: election.id,
      communeId: inseeCode,
      round2Votes: { not: null },
    },
  });
  const hadSecondRound = t2Count > 0;

  const round1 = await db.electionRound.findUnique({
    where: { electionId_round: { electionId: election.id, round: 1 } },
    select: { participationRate: true, registeredVoters: true },
  });

  let participationT2: number | null = null;
  if (hadSecondRound) {
    const round2 = await db.electionRound.findUnique({
      where: { electionId_round: { electionId: election.id, round: 2 } },
      select: { participationRate: true },
    });
    participationT2 = round2?.participationRate ? Number(round2.participationRate) : null;
  }

  const electedMayor = await db.candidacy.findFirst({
    where: {
      electionId: election.id,
      communeId: inseeCode,
      isElected: true,
    },
    orderBy: { round1Pct: "desc" },
    select: { candidateName: true },
  });

  return {
    participationT1: round1?.participationRate ? Number(round1.participationRate) : 0,
    registeredVoters: round1?.registeredVoters ?? 0,
    winningList: {
      name: topList.listName ?? topList.candidateName,
      nuance: topList.partyLabel,
      pct: topList.round1Pct ? Number(topList.round1Pct) : 0,
      seatsWon: null,
    },
    totalLists: listCount,
    hadSecondRound,
    participationT2,
    electedMayor: electedMayor ? { fullName: electedMayor.candidateName, gender: null } : null,
  };
});
