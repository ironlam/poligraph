import { cacheLife, cacheTag } from "next/cache";
import { Prisma } from "@/generated/prisma";
import { ELECTIONS_AGREGEES_SOURCE, resultatsAgregesSyncKey } from "@/config/elections-agregees";
import { db } from "@/lib/db";
import { cantonDepartmentCode } from "@/lib/territoires/canton-nom";
import { functionRank } from "@/lib/territoires/executif";

/**
 * Page of one canton (Territoires v2, lot D): the pair of departmental councillors the national
 * register lists today, the 2021 results added up over the canton, and the communes where its
 * pairs received votes. A canton is an electoral district, not a collectivity: no accounts, no
 * competences of its own.
 *
 * Measured on 2026-11-29: 2 028 cantons in 2021, codes identical in the register (`2901`) and in
 * the results (`CAN-2901`); 233 communes span several cantons, so the turnout of a canton cannot
 * be rebuilt from the per-commune files and is never shown.
 */

export const CANTON_ELECTION_SLUG = "departementales-2021";

export interface CantonBinome {
  /** As the ministry wrote it: « M. FAURE Kévin et Mme HÉRÉ Jacqueline ». */
  name: string;
  /** Nuance given by the ministry, never chosen by the pair. */
  nuance: string | null;
  votes: number;
  /** Share of the valid votes of the canton (sum of the pairs' votes), two decimals. */
  pct: number | null;
}

export interface CantonTour {
  round: 1 | 2;
  date: string | null;
  /** Sum of the pairs' votes: the valid votes of the canton. */
  validVotes: number;
  /** Sorted by votes, descending. */
  binomes: CantonBinome[];
  importedAt: string | null;
}

export interface CantonCommune {
  inseeCode: string;
  name: string;
  /** The commune spans several cantons: only part of it votes here. */
  partagee: boolean;
  population: number | null;
}

export interface CantonConseiller {
  firstName: string;
  lastName: string;
  /** "M" or "F" as coded by the register. */
  gender: string | null;
  mandateStart: string | null;
  /** Head of the departmental council (0) or vice-president rank; null for any other line. */
  rang: number | null;
}

export interface CantonPage {
  code: string;
  name: string;
  departmentCode: string;
  election: { slug: string; title: string };
  /** Round 2 then round 1 is the reading order; stored here round 1 then round 2. */
  tours: CantonTour[];
  /** Pairs standing in round 1, even when no per-commune result was published. */
  binomesCount: number;
  /** Alphabetical: the page ranks no commune (D17). */
  communes: CantonCommune[];
  /** Sum of the communes' populations, only when none is shared and all share one vintage. */
  population: { total: number; millesime: number; producer: string; sourceUrl: string } | null;
  conseillers: CantonConseiller[];
  registerDate: string | null;
  source: { label: string; url: string };
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

function pct(votes: number, total: number): number | null {
  return total > 0 ? Math.round((votes / total) * 10_000) / 100 : null;
}

interface CandidacyRow {
  id: string;
  candidateName: string | null;
  partyLabel: string | null;
  constituencyName: string | null;
}

interface VoteRow {
  candidacyId: string;
  round: number;
  votes: number;
}

interface CommuneRow {
  communeId: string;
  name: string;
  cantons: number;
}

interface PopulationRow {
  communeId: string;
  millesime: number;
  populationMunicipale: number;
  effectiveFrom: Date;
  producer: string;
  sourceUrl: string;
}

interface ConseillerRow {
  firstName: string;
  lastName: string;
  gender: string | null;
  mandateStart: Date | null;
  functionLabel: string | null;
  registerDate: Date | null;
}

/** Pure: the rows of the readers to the page's shape. Null when the canton held no pair. */
export function cantonPage(input: {
  code: string;
  election: { slug: string; title: string; round1Date: Date | null; round2Date: Date | null };
  candidacies: readonly CandidacyRow[];
  votes: readonly VoteRow[];
  communes: readonly CommuneRow[];
  populations?: readonly PopulationRow[];
  conseillers: readonly ConseillerRow[];
  importedAt?: Partial<Record<1 | 2, Date | null>>;
  today?: Date;
}): CantonPage | null {
  const { code, election, candidacies } = input;
  if (candidacies.length === 0) return null;
  const name = candidacies.find((c) => c.constituencyName)?.constituencyName ?? code;

  const tours = ([1, 2] as const).flatMap((round): CantonTour[] => {
    const rows = input.votes.filter((v) => v.round === round);
    if (rows.length === 0) return [];
    const validVotes = rows.reduce((n, v) => n + v.votes, 0);
    const binomes = rows
      .map((v): CantonBinome => {
        const c = candidacies.find((x) => x.id === v.candidacyId);
        return {
          name: c?.candidateName ?? "Binôme sans nom",
          nuance: c?.partyLabel ?? null,
          votes: v.votes,
          pct: pct(v.votes, validVotes),
        };
      })
      .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name, "fr"));
    return [
      {
        round,
        date: iso(round === 1 ? election.round1Date : election.round2Date),
        validVotes,
        binomes,
        importedAt: iso(input.importedAt?.[round]),
      },
    ];
  });

  // The vintage in force for each commune, as on the commune page.
  const now = (input.today ?? new Date()).getTime();
  const byCommune = new Map<string, PopulationRow>();
  for (const p of input.populations ?? []) {
    if (p.effectiveFrom.getTime() > now) continue;
    const held = byCommune.get(p.communeId);
    if (!held || p.effectiveFrom > held.effectiveFrom) byCommune.set(p.communeId, p);
  }
  const communes = input.communes
    .map((c) => ({
      inseeCode: c.communeId,
      name: c.name,
      partagee: c.cantons > 1,
      population: byCommune.get(c.communeId)?.populationMunicipale ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr") || a.inseeCode.localeCompare(b.inseeCode));

  const first = communes[0] ? byCommune.get(communes[0].inseeCode) : undefined;
  const memeMillesime = communes.every(
    (c) => byCommune.get(c.inseeCode)?.millesime === first?.millesime
  );
  const population =
    first && memeMillesime && communes.every((c) => !c.partagee && c.population !== null)
      ? {
          total: communes.reduce((n, c) => n + (c.population ?? 0), 0),
          millesime: first.millesime,
          producer: first.producer,
          sourceUrl: first.sourceUrl,
        }
      : null;

  const conseillers = input.conseillers
    .map((m) => {
      const rank = functionRank(m.functionLabel);
      return {
        firstName: m.firstName,
        lastName: m.lastName,
        gender: m.gender,
        mandateStart: iso(m.mandateStart),
        rang: rank < 500 ? rank : null,
      };
    })
    .sort(
      (a, b) =>
        (a.mandateStart ?? "").localeCompare(b.mandateStart ?? "") ||
        a.lastName.localeCompare(b.lastName, "fr")
    );

  return {
    code,
    name,
    departmentCode: cantonDepartmentCode(code),
    election: { slug: election.slug, title: election.title },
    tours,
    binomesCount: candidacies.length,
    communes,
    population,
    conseillers,
    registerDate: iso(input.conseillers[0]?.registerDate),
    source: { ...ELECTIONS_AGREGEES_SOURCE },
  };
}

export async function getCantonPage(code: string): Promise<CantonPage | null> {
  "use cache";
  cacheTag("territoires", `canton:${code}`);
  cacheLife("synced");
  if (!/^[0-9]{4,5}$/.test(code)) return null;
  const election = await db.election.findUnique({
    where: { slug: CANTON_ELECTION_SLUG },
    select: { id: true, slug: true, title: true, round1Date: true, round2Date: true },
  });
  if (!election) return null;
  // Served by the index on constituencyCode.
  const candidacies = await db.candidacy.findMany({
    where: { constituencyCode: `CAN-${code}`, electionId: election.id },
    select: { id: true, candidateName: true, partyLabel: true, constituencyName: true },
    // Measured on 2026-11-29: 14 pairs at most in one canton. A literal, read by the guard.
    take: 40,
  });
  if (candidacies.length === 0) return null;
  const ids = candidacies.map((c) => c.id);

  const [sums, communes, conseillers, syncs] = await Promise.all([
    // Served by the index on (candidacyId, round).
    db.communeCandidacyResult.groupBy({
      by: ["candidacyId", "round"],
      where: { candidacyId: { in: ids } },
      _sum: { votes: true },
    }),
    // Communes where the canton's pairs got votes, and how many cantons each one spans in 2021.
    db.$queryRaw<CommuneRow[]>(Prisma.sql`
      SELECT v."communeId", c.name, count(DISTINCT k."constituencyCode")::int AS cantons
      FROM "CommuneCandidacyResult" v
      JOIN "Candidacy" k ON k.id = v."candidacyId" AND k."electionId" = ${election.id}
      JOIN "Commune" c ON c.id = v."communeId"
      WHERE v.round = 1 AND v."communeId" IN (
        SELECT DISTINCT "communeId" FROM "CommuneCandidacyResult"
        WHERE round = 1 AND "candidacyId" IN (${Prisma.join(ids)})
      )
      GROUP BY v."communeId", c.name
    `),
    db.conseilMembre.findMany({
      where: {
        niveau: "DEPARTEMENTAL",
        territoryCode: cantonDepartmentCode(code),
        subdivisionCode: code,
      },
      select: {
        firstName: true,
        lastName: true,
        gender: true,
        mandateStart: true,
        functionLabel: true,
        registerDate: true,
      },
      take: 10,
    }),
    db.syncMetadata.findMany({
      where: {
        sourceKey: {
          in: [
            resultatsAgregesSyncKey(CANTON_ELECTION_SLUG, 1),
            resultatsAgregesSyncKey(CANTON_ELECTION_SLUG, 2),
          ],
        },
      },
      select: { sourceKey: true, lastSyncAt: true },
    }),
  ]);
  const populations = communes.length
    ? await db.communePopulation.findMany({
        where: {
          communeId: { in: communes.map((c) => c.communeId) },
          effectiveFrom: { lte: new Date() },
        },
        select: {
          communeId: true,
          millesime: true,
          populationMunicipale: true,
          effectiveFrom: true,
          producer: true,
          sourceUrl: true,
        },
      })
    : [];
  const syncOf = (round: 1 | 2) =>
    syncs.find((s) => s.sourceKey === resultatsAgregesSyncKey(CANTON_ELECTION_SLUG, round))
      ?.lastSyncAt ?? null;

  return cantonPage({
    code,
    election,
    candidacies,
    votes: sums.map((s) => ({
      candidacyId: s.candidacyId,
      round: s.round,
      votes: s._sum.votes ?? 0,
    })),
    communes,
    populations,
    conseillers,
    importedAt: { 1: syncOf(1), 2: syncOf(2) },
  });
}
