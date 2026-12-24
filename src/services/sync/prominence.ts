/**
 * Prominence score recalculation service. The formula lives in config/prominence.ts.
 *
 * Score range: 0–1000
 * Components:
 *   mandateWeight  (0–400) — highest mandate/party-role weight, current vs past
 *   activityScore  (0–200) — votes, press mentions over 12 months, fact-check mentions
 *   mediaScore     (0–150) — press coverage over the last 3 months
 *   recencyBonus   (0–150) — bonus for currently active politicians
 *   candidacyBonus (0–300) — declared or official 2027 presidential candidate
 */

import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import {
  MANDATE_WEIGHTS,
  PARTY_ROLE_WEIGHTS,
  CURRENT_MANDATE_MULTIPLIER,
  PAST_MANDATE_MULTIPLIER,
  ACTIVITY_CONFIG,
  MEDIA_CONFIG,
  RECENCY_CONFIG,
  CANDIDACY_CONFIG,
  SCORE_CAPS,
  pressPoints,
} from "@/config/prominence";
import { PUBLIC_TRACKED_PRESIDENTIAL_CANDIDACY_WHERE } from "@/lib/data/presidential-candidacy-policy";
import { getElectionIdBySlug } from "@/lib/elections/election-id";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ProminenceOptions {
  dryRun?: boolean;
}

export interface ProminenceStats {
  totalPoliticians: number;
  updated: number;
  maxScore: number;
  averageScore: number;
}

interface PoliticianData {
  id: string;
  mandates: {
    type: string;
    isCurrent: boolean;
    endDate: Date | null;
  }[];
  partyHistory: {
    role: string;
    endDate: Date | null;
  }[];
  _count: {
    votes: number;
    factCheckMentions: number;
  };
}

// ---------------------------------------------------------------------------
// Score helpers
// ---------------------------------------------------------------------------

function cap(value: number, max: number): number {
  return Math.min(Math.round(value), max);
}

function calcMandateWeight(p: PoliticianData): number {
  let bestMandateScore = 0;
  for (const m of p.mandates) {
    const baseWeight = MANDATE_WEIGHTS[m.type as keyof typeof MANDATE_WEIGHTS] ?? 0;
    const multiplier = m.isCurrent ? CURRENT_MANDATE_MULTIPLIER : PAST_MANDATE_MULTIPLIER;
    const score = baseWeight * multiplier;
    if (score > bestMandateScore) bestMandateScore = score;
  }

  let bestRoleScore = 0;
  for (const pm of p.partyHistory) {
    const roleWeight = PARTY_ROLE_WEIGHTS[pm.role as keyof typeof PARTY_ROLE_WEIGHTS] ?? 0;
    const multiplier = pm.endDate === null ? CURRENT_MANDATE_MULTIPLIER : PAST_MANDATE_MULTIPLIER;
    const score = roleWeight * multiplier;
    if (score > bestRoleScore) bestRoleScore = score;
  }

  return cap(Math.max(bestMandateScore, bestRoleScore), SCORE_CAPS.mandate);
}

function calcActivityScore(p: PoliticianData, yearMentionCount: number): number {
  const votePoints = cap(
    p._count.votes * ACTIVITY_CONFIG.pointsPerVote,
    ACTIVITY_CONFIG.maxVotePoints
  );
  const yearPressPoints = pressPoints(
    yearMentionCount,
    ACTIVITY_CONFIG.maxPressPoints,
    ACTIVITY_CONFIG.pressSaturation
  );
  const factCheckPoints = cap(
    p._count.factCheckMentions * ACTIVITY_CONFIG.pointsPerFactCheck,
    ACTIVITY_CONFIG.maxFactCheckPoints
  );

  return cap(votePoints + yearPressPoints + factCheckPoints, SCORE_CAPS.activity);
}

function calcMediaScore(recentMentionCount: number): number {
  return pressPoints(recentMentionCount, SCORE_CAPS.media, MEDIA_CONFIG.saturation);
}

function calcRecencyBonus(p: PoliticianData): number {
  const hasCurrentMandate = p.mandates.some((m) => m.isCurrent);
  if (hasCurrentMandate) return RECENCY_CONFIG.currentMandateBonus;

  const hasActiveRole = p.partyHistory.some((pm) => pm.role !== "MEMBRE" && pm.endDate === null);
  if (hasActiveRole) return RECENCY_CONFIG.activePartyRoleBonus;

  const fiveYearsAgo = new Date();
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  const recentlyEnded = p.mandates.some(
    (m) => !m.isCurrent && m.endDate && m.endDate >= fiveYearsAgo
  );
  if (recentlyEnded) return RECENCY_CONFIG.recentlyActiveBonus;

  return 0;
}

// ---------------------------------------------------------------------------
// Main service
// ---------------------------------------------------------------------------

/** Politicians with a public, declared or official 2027 presidential candidacy. */
async function loadPresidentialCandidateIds(): Promise<Set<string>> {
  const electionId = await getElectionIdBySlug(PRESIDENTIELLE_2027_SLUG);
  if (electionId === null) return new Set();
  const where: Prisma.CandidacyWhereInput = {
    ...PUBLIC_TRACKED_PRESIDENTIAL_CANDIDACY_WHERE,
    electionId,
    status: { in: ["DECLARE", "OFFICIAL"] },
  };
  const rows = await db.candidacy.findMany({ where, select: { politicianId: true } });
  return new Set(rows.flatMap((r) => (r.politicianId ? [r.politicianId] : [])));
}

/** Press mentions per politician for articles published within the last `months` months. */
async function countPressMentionsSince(months: number): Promise<Map<string, number>> {
  const since = new Date();
  since.setMonth(since.getMonth() - months);
  const rows = await db.pressArticleMention.groupBy({
    by: ["politicianId"],
    where: { article: { publishedAt: { gte: since } } },
    _count: { politicianId: true },
  });
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.politicianId, r._count.politicianId);
  return counts;
}

async function queryProminenceScores(): Promise<{ id: string; score: number }[]> {
  const politicians = await db.politician.findMany({
    select: {
      id: true,
      mandates: {
        select: { type: true, isCurrent: true, endDate: true },
      },
      partyHistory: {
        select: { role: true, endDate: true },
      },
      _count: {
        select: {
          votes: true,
          factCheckMentions: true,
        },
      },
    },
  });

  const [recentMentionMap, yearMentionMap, presidentialCandidates] = await Promise.all([
    countPressMentionsSince(MEDIA_CONFIG.recentMonths),
    countPressMentionsSince(ACTIVITY_CONFIG.pressMonths),
    loadPresidentialCandidateIds(),
  ]);

  return politicians.map((p) => {
    const mandateWeight = calcMandateWeight(p);
    const activityScore = calcActivityScore(p, yearMentionMap.get(p.id) ?? 0);
    const mediaScore = calcMediaScore(recentMentionMap.get(p.id) ?? 0);
    const recencyBonus = calcRecencyBonus(p);
    let candidacyBonus = 0;
    if (presidentialCandidates.has(p.id)) {
      candidacyBonus = CANDIDACY_CONFIG.presidentialDeclaredBonus;
    }

    const total = cap(
      mandateWeight + activityScore + mediaScore + recencyBonus + candidacyBonus,
      SCORE_CAPS.total
    );

    return { id: p.id, score: total };
  });
}

export async function recalculateProminence(
  options: ProminenceOptions = {}
): Promise<ProminenceStats> {
  const { dryRun = false } = options;
  const updates = await queryProminenceScores();

  // 4. Batch update using parameterized raw SQL (avoids Prisma transaction timeout on serverless).
  // Only rows whose score moves are written: rewriting 50 000 unchanged rows on every run cost WAL,
  // dead tuples and a trigger call per row for nothing.
  let written = 0;
  if (!dryRun) {
    const CHUNK_SIZE = 500;
    for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
      const chunk = updates.slice(i, i + CHUNK_SIZE);
      // Politician.id is cuid (TEXT), not UUID. Casting to ::uuid breaks the
      // join in adapter-pg (error 42883: operator does not exist: text = uuid).
      const values = Prisma.join(chunk.map((u) => Prisma.sql`(${u.id}, ${u.score}::int)`));
      written +=
        await db.$executeRaw`UPDATE "Politician" p SET "prominenceScore" = c.score::int FROM (VALUES ${values}) AS c(id, score) WHERE p.id = c.id AND p."prominenceScore" IS DISTINCT FROM c.score::int`;
    }
  }

  const scores = updates.map((u) => u.score);

  return {
    totalPoliticians: updates.length,
    updated: written,
    maxScore: scores.length > 0 ? Math.max(...scores) : 0,
    averageScore:
      scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
  };
}
