import { cacheLife, cacheTag } from "next/cache";
import type { VotePosition } from "@/generated/prisma";
import { db } from "@/lib/db";
import { sortPresidentialCandidatesBySurname } from "@/lib/presidentielle/candidate-order";
import { PUBLIC_PRESIDENTIAL_MEASURE_WHERE } from "@/lib/presidentielle/publication";
import {
  buildPoliticianBudgetVotes,
  getBudgetData,
  type BudgetDecision,
  type PoliticianBudgetVote,
} from "./budget";
import { getPresidentialElectionId } from "./politician-candidacy";
import { PUBLIC_TRACKED_PRESIDENTIAL_CANDIDACY_WHERE } from "./presidential-candidacy-policy";

/**
 * The declared presidential candidacies as the budget page shows them: what each one voted on the
 * year's structuring votes when they sat in a chamber, and how many published measures they carry
 * on the economy and budget subject. Two facts side by side, never a comparison between them: no
 * score, no "said one thing, voted another".
 *
 * One rule for everyone: a candidacy appears when it has a declared or official status and at
 * least one of the two facts. Surname order, the one order of the presidential hub.
 */

export interface BudgetCandidate {
  candidacyId: string;
  name: string;
  slug: string;
  partyLabel: string | null;
  /** Published measures currently carried on the economy and budget subject. */
  measureCount: number;
  /** Structuring votes taken in their chamber while they sat there. Empty for a non-parliamentarian. */
  votes: PoliticianBudgetVote[];
}

interface CandidacyRow {
  id: string;
  candidateName: string;
  partyLabel: string | null;
  party: { shortName: string | null; name: string } | null;
  politician: { id: string; slug: string; lastName: string } | null;
}

interface VoteRow {
  politicianId: string;
  scrutinId: string;
  position: VotePosition;
}

interface MandateRow {
  politicianId: string;
  type: string;
  startDate: Date;
  endDate: Date | null;
}

/** Pure assembly, exported for the tests. */
export function buildBudgetCandidates(input: {
  candidacies: CandidacyRow[];
  decisions: BudgetDecision[];
  votes: VoteRow[];
  mandates: MandateRow[];
  measureCounts: ReadonlyMap<string, number>;
}): BudgetCandidate[] {
  const candidates: BudgetCandidate[] = [];
  for (const row of sortPresidentialCandidatesBySurname(input.candidacies)) {
    const politician = row.politician;
    if (!politician) continue;
    const positions = new Map(
      input.votes
        .filter((v) => v.politicianId === politician.id)
        .map((v) => [v.scrutinId, v.position])
    );
    const mandates = input.mandates.filter((m) => m.politicianId === politician.id);
    const votes = buildPoliticianBudgetVotes(input.decisions, positions, mandates);
    const measureCount = input.measureCounts.get(row.id) ?? 0;
    if (votes.length === 0 && measureCount === 0) continue;
    candidates.push({
      candidacyId: row.id,
      name: row.candidateName,
      slug: politician.slug,
      partyLabel: row.partyLabel ?? row.party?.shortName ?? row.party?.name ?? null,
      measureCount,
      votes,
    });
  }
  return candidates;
}

/**
 * Four light reads, each bounded by the field of one election (a few dozen candidacies) and by
 * the year's structuring votes (about ten scrutins): the candidacies, then their votes, mandates
 * and measure counts together. Three at once at most, the pool holds four connections.
 */
async function loadBudgetCandidates(electionId: string, year: number): Promise<BudgetCandidate[]> {
  const [data, candidacies] = await Promise.all([
    getBudgetData(year),
    db.candidacy.findMany({
      where: {
        electionId,
        ...PUBLIC_TRACKED_PRESIDENTIAL_CANDIDACY_WHERE,
        status: { in: ["DECLARE", "OFFICIAL"] },
      },
      select: {
        id: true,
        candidateName: true,
        partyLabel: true,
        party: { select: { shortName: true, name: true } },
        politician: { select: { id: true, slug: true, lastName: true } },
      },
      take: 200,
    }),
  ]);
  if (candidacies.length === 0) return [];

  const decisions = data.textes.flatMap((t) => t.decisions);
  const politicianIds = candidacies.flatMap((c) => (c.politician ? [c.politician.id] : []));
  const hasDecisions = decisions.length > 0;

  const [votes, mandates, counts] = await Promise.all([
    hasDecisions
      ? db.vote.findMany({
          where: {
            politicianId: { in: politicianIds },
            scrutinId: { in: decisions.map((d) => d.id) },
          },
          select: { politicianId: true, scrutinId: true, position: true },
        })
      : [],
    hasDecisions
      ? db.mandate.findMany({
          where: { politicianId: { in: politicianIds }, type: { in: ["DEPUTE", "SENATEUR"] } },
          select: { politicianId: true, type: true, startDate: true, endDate: true },
        })
      : [],
    db.measure.groupBy({
      by: ["candidacyId"],
      where: {
        ...PUBLIC_PRESIDENTIAL_MEASURE_WHERE,
        electionId,
        theme: "ECONOMIE_BUDGET",
        candidacyId: { in: candidacies.map((c) => c.id) },
      },
      _count: { _all: true },
    }),
  ]);

  const measureCounts = new Map<string, number>();
  for (const row of counts) {
    if (row.candidacyId) measureCounts.set(row.candidacyId, row._count._all);
  }

  return buildBudgetCandidates({ candidacies, decisions, votes, mandates, measureCounts });
}

async function getBudgetCandidatesCached(
  electionId: string,
  year: number
): Promise<BudgetCandidate[]> {
  "use cache";
  cacheTag("votes");
  cacheTag(`election-measures:${electionId}`);
  cacheTag(`election-candidacies:${electionId}`);
  cacheLife("synced");

  return loadBudgetCandidates(electionId, year);
}

/** Empty when the presidential election is not in the base, or when no candidacy has either fact. */
export async function getBudgetCandidates(year: number): Promise<BudgetCandidate[]> {
  const electionId = await getPresidentialElectionId();
  if (electionId === null) return [];
  return getBudgetCandidatesCached(electionId, year);
}
