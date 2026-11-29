import "server-only";

import { Prisma, type ElectionType } from "@/generated/prisma";
import { db } from "@/lib/db";
import { ELECTIONS_AGREGEES_SOURCE, SCRUTINS_AGREGES } from "@/config/elections-agregees";
import { isMissingResultTable } from "@/lib/data/territoires-presidentielle";

/**
 * Results of one commune for the elections imported from the aggregated dataset (Territoires v2,
 * lot D): legislative and European 2024, regional and departmental 2021. Not cached here: the
 * caller's "use cache" boundary (readCommuneDossier) carries the tags.
 *
 * One round trip, bounded: eight round rows at most, and per round the candidates with the most
 * votes up to `MAX_CANDIDATS_PAR_TOUR`, with their total count so a cut never goes unseen.
 */

/** Measured 2026-11-29: 184 at most (Paris, legislative 2024 round 1). */
export const MAX_CANDIDATS_PAR_TOUR = 250;

export interface ScrutinAgregeCandidat {
  /** Candidate, head of a regional list, departmental pair or European list, as stored. */
  name: string;
  listName: string | null;
  /** Nuance given by the ministry of the Interior, never chosen by the candidate. */
  nuance: string | null;
  votes: number;
  /** Share of the commune's valid votes, null when they are unknown or zero. */
  pct: number | null;
  /** Constituency, canton or region the candidate stood in; null for a national list. */
  perimetre: { code: string; name: string | null } | null;
}

export interface ScrutinAgregeTour {
  round: 1 | 2;
  date: string | null;
  registeredVoters: number | null;
  actualVoters: number | null;
  participationRate: number | null;
  blankVotes: number | null;
  nullVotes: number | null;
  validVotes: number | null;
  /** Sorted by votes, descending. */
  candidats: ScrutinAgregeCandidat[];
  /** Candidates with votes in the commune for this round, `candidats` being possibly cut. */
  candidatsTotal: number;
  /** Reading date of the source for this round, null when unknown. */
  importedAt: string | null;
}

export interface ScrutinAgregeBlock {
  electionSlug: string;
  type: ElectionType;
  title: string;
  round1Date: string | null;
  /** Round 1 then round 2, only the rounds published for the commune. */
  tours: ScrutinAgregeTour[];
  /**
   * Constituencies, cantons or region the commune's candidates stood in, sorted by code. More
   * than one: the commune is shared, and no elected member is attributed to it on that basis.
   */
  perimetres: Array<{ code: string; name: string | null }>;
  source: { label: string; url: string };
}

interface CandidatJson {
  name: string;
  listName: string | null;
  nuance: string | null;
  code: string | null;
  perimetre: string | null;
  votes: number;
}

export interface ScrutinAgregeRow {
  slug: string;
  type: ElectionType;
  title: string;
  shortTitle: string | null;
  round1Date: Date | null;
  round2Date: Date | null;
  round: number;
  registeredVoters: number | null;
  actualVoters: number | null;
  participationRate: Prisma.Decimal | number | string | null;
  blankVotes: number | null;
  nullVotes: number | null;
  validVotes: number | null;
  lastSyncAt: Date | null;
  candidats: CandidatJson[] | null;
  total: number | null;
}

function pct(votes: number, valid: number | null): number | null {
  if (valid == null || valid === 0) return null;
  return Math.round((votes / valid) * 10_000) / 100;
}

function queryRows(inseeCode: string): Promise<ScrutinAgregeRow[]> {
  return db.$queryRaw<ScrutinAgregeRow[]>(Prisma.sql`
    SELECT e.slug, e.type, e.title, e."shortTitle", e."round1Date", e."round2Date",
           r.round, r."registeredVoters", r."actualVoters", r."participationRate",
           r."blankVotes", r."nullVotes", r."validVotes",
           s."lastSyncAt", x.candidats, x.total
    FROM "CommuneElectionRound" r
    JOIN "Election" e ON e.id = r."electionId" AND e.slug IN (${Prisma.join(SCRUTINS_AGREGES)})
    -- Same key as resultatsAgregesSyncKey(slug, round), rebuilt in SQL.
    LEFT JOIN "SyncMetadata" s ON s."sourceKey" = 'resultats-agreges:' || e.slug || ':t' || r.round
    LEFT JOIN LATERAL (
      SELECT json_agg(json_build_object(
               'name', t."candidateName", 'listName', t."listName", 'nuance', t."partyLabel",
               'code', t."constituencyCode", 'perimetre', t."constituencyName", 'votes', t.votes
             ) ORDER BY t.votes DESC, t."candidateName") AS candidats,
             max(t.total)::int AS total
      FROM (
        SELECT k."candidateName", k."listName", k."partyLabel", k."constituencyCode",
               k."constituencyName", v.votes, count(*) OVER () AS total
        FROM "CommuneCandidacyResult" v
        JOIN "Candidacy" k ON k.id = v."candidacyId"
        WHERE v."communeId" = r."communeId" AND v.round = r.round AND k."electionId" = e.id
        ORDER BY v.votes DESC
        LIMIT ${MAX_CANDIDATS_PAR_TOUR}
      ) t
    ) x ON true
    WHERE r."communeId" = ${inseeCode}
    ORDER BY e."round1Date" DESC NULLS LAST, r.round ASC
    LIMIT ${SCRUTINS_AGREGES.length * 2}
  `);
}

/** Pure: rows of the query into one block per election, most recent first. */
export function blocsScrutins(rows: ScrutinAgregeRow[]): ScrutinAgregeBlock[] {
  const slugs = [...new Set(rows.map((r) => r.slug))];
  return slugs.map((slug): ScrutinAgregeBlock => {
    const lignes = rows.filter((r) => r.slug === slug && (r.round === 1 || r.round === 2));
    const e = lignes[0]!;
    const perimetres = new Map<string, string | null>();
    const tours = lignes.map((r): ScrutinAgregeTour => {
      const round = r.round as 1 | 2;
      const date = round === 1 ? r.round1Date : r.round2Date;
      const candidats = (r.candidats ?? []).map((c): ScrutinAgregeCandidat => {
        if (c.code) perimetres.set(c.code, c.perimetre);
        return {
          name: c.name,
          listName: c.listName,
          nuance: c.nuance,
          votes: c.votes,
          pct: pct(c.votes, r.validVotes),
          perimetre: c.code ? { code: c.code, name: c.perimetre } : null,
        };
      });
      return {
        round,
        date: date ? date.toISOString() : null,
        registeredVoters: r.registeredVoters,
        actualVoters: r.actualVoters,
        participationRate: r.participationRate != null ? Number(r.participationRate) : null,
        blankVotes: r.blankVotes,
        nullVotes: r.nullVotes,
        validVotes: r.validVotes,
        candidats,
        candidatsTotal: r.total ?? candidats.length,
        importedAt: r.lastSyncAt ? r.lastSyncAt.toISOString() : null,
      };
    });
    return {
      electionSlug: slug,
      type: e.type,
      title: e.shortTitle ?? e.title,
      round1Date: e.round1Date ? e.round1Date.toISOString() : null,
      tours,
      perimetres: [...perimetres]
        .map(([code, name]) => ({ code, name }))
        .sort((a, b) => a.code.localeCompare(b.code)),
      source: { ...ELECTIONS_AGREGEES_SOURCE },
    };
  });
}

/** Empty when nothing is published for the commune: a type without data is absent, never zero. */
export async function readCommuneScrutinsAgreges(inseeCode: string): Promise<ScrutinAgregeBlock[]> {
  try {
    return blocsScrutins(await queryRows(inseeCode));
  } catch (error) {
    // A database where the manual SQL creating CommuneCandidacyResult was never applied holds no
    // result either: the commune page renders without them. Any other error propagates.
    if (!isMissingResultTable(error)) throw error;
    return [];
  }
}
