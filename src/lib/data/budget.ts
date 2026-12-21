import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import type { Chamber, DossierStatus, VotePosition, VotingResult } from "@/generated/prisma";
import { MOTION_DE_CENSURE_CODE } from "@/lib/votes/motions-de-censure";
import {
  BUDGET_TITLE_FRAGMENTS,
  classifyBudgetDossier,
  classifyBudgetScrutinInDossier,
  isEngagementTitle,
  type BudgetEtape,
  type BudgetTexte,
} from "@/lib/budget/textes";
import {
  toConstitutionalDecision,
  type ConstitutionalDecision,
} from "@/lib/legislation/constitutional-decision";

/**
 * Data of the budget and debt page and of the budget block on a politician's votes: the
 * structuring votes of a year's two budget texts, with the chambers' own counts. Counts and links
 * only, read from the base; the selection is the closed rule of `classifyBudgetScrutin`.
 */

export interface BudgetDecision {
  id: string;
  slug: string;
  /** Official title, as published by the chamber. */
  title: string;
  texte: BudgetTexte;
  etape: BudgetEtape;
  chamber: Chamber;
  votingDate: Date;
  result: VotingResult;
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  sourceUrl: string | null;
  /**
   * For a 49-3 censure motion, the official title of the engagement it answers ("Engagement de la
   * responsabilité du Gouvernement sur le vote en lecture définitive du projet de loi…"). Absent
   * on every other vote, and on a motion synced before the column existed.
   */
  engagementTitle?: string | null;
}

export interface BudgetDossier {
  slug: string;
  title: string;
  status: DossierStatus;
  /** Decision of the Conseil constitutionnel, once the AN records it in the dossier. */
  constitutionalDecision?: ConstitutionalDecision | null;
}

export interface BudgetTexteData {
  texte: BudgetTexte;
  /** Legislative dossier the scrutins are attached to, when the base links one. */
  dossier: BudgetDossier | null;
  /** Oldest first: the order in which the text moved through the chambers. */
  decisions: BudgetDecision[];
}

export interface BudgetData {
  year: number;
  textes: BudgetTexteData[];
  total: number;
}

interface DecisionRow {
  id: string;
  slug: string;
  title: string;
  chamber: Chamber;
  votingDate: Date;
  result: VotingResult;
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  sourceUrl: string | null;
  dossierSlug: string | null;
  dossierTitle: string | null;
  /** Official title of the dossier, which names the text when the scrutin title does not. */
  dossierOfficialTitle: string | null;
  dossierStatus: DossierStatus | null;
  /** CC-CONCLUSION entry of the dossier timeline, found in SQL so the timeline is not fetched. */
  ccConclusion?: unknown;
  /** Title the scrutin's own AN file gives to its dossier (Scrutin.officialDossierTitle). */
  engagementTitle: string | null;
}

const TEXTE_ORDER: BudgetTexte[] = ["PLF", "PLFSS"];

/**
 * The SQL only narrows the read to a few dozen rows (two scrutin types, the year in the title, or
 * a censure motion attached to the year's dossiers or to an engagement naming the year's texts);
 * `classifyBudgetScrutinInDossier` then gives the verdict, so the rule lives in one place.
 */
async function queryDecisionRows(year: number): Promise<DecisionRow[]> {
  const plf = `%${BUDGET_TITLE_FRAGMENTS.PLF} ${year}%`;
  const plfss = `%${BUDGET_TITLE_FRAGMENTS.PLFSS} ${year}%`;
  // The AN writes some engagement titles with doubled spaces ("financement  de la sécurité
  // sociale"): spaces are folded before the comparison, as the classifier does.
  const engagement = Prisma.sql`regexp_replace(s."officialDossierTitle", '[[:space:]]+', ' ', 'g')`;
  return db.$queryRaw<DecisionRow[]>(Prisma.sql`
    SELECT s."id", s."slug", s."title", s."chamber"::text AS "chamber", s."votingDate",
           s."result"::text AS "result", s."votesFor", s."votesAgainst", s."votesAbstain",
           s."sourceUrl",
           d."slug" AS "dossierSlug",
           COALESCE(d."shortTitle", d."title") AS "dossierTitle",
           d."title" AS "dossierOfficialTitle",
           d."status"::text AS "dossierStatus",
           jsonb_path_query_first(d."timeline", 'lax $.** ? (@.code == "CC-CONCLUSION")') AS "ccConclusion",
           s."officialDossierTitle" AS "engagementTitle"
    FROM "Scrutin" s
    LEFT JOIN "LegislativeDossier" d ON d."id" = s."dossierLegislatifId"
    WHERE s."slug" IS NOT NULL
      AND (
        (s."type" IN ('FINAL', 'MOTION') AND (s."title" ILIKE ${plf} OR s."title" ILIKE ${plfss}))
        OR (s."codeTypeVote" = ${MOTION_DE_CENSURE_CODE}
            AND (d."title" ILIKE ${plf} OR d."title" ILIKE ${plfss}
                 OR ${engagement} ILIKE ${plf}
                 OR ${engagement} ILIKE ${plfss}))
      )
    ORDER BY s."votingDate" ASC, s."sequence" ASC
  `);
}

/** Pure assembly of the rows, exported for the tests. */
export function buildBudgetData(rows: DecisionRow[], year: number): BudgetData {
  const textes = new Map<BudgetTexte, BudgetTexteData>(
    TEXTE_ORDER.map((texte) => [texte, { texte, dossier: null, decisions: [] }])
  );
  let total = 0;

  for (const row of rows) {
    const kind = classifyBudgetScrutinInDossier(
      row.title,
      row.dossierOfficialTitle,
      row.engagementTitle
    );
    if (!kind || kind.year !== year) continue;
    const entry = textes.get(kind.texte);
    if (!entry) continue;
    entry.decisions.push({
      id: row.id,
      slug: row.slug,
      title: row.title,
      texte: kind.texte,
      etape: kind.etape,
      chamber: row.chamber,
      votingDate: row.votingDate,
      result: row.result,
      votesFor: row.votesFor,
      votesAgainst: row.votesAgainst,
      votesAbstain: row.votesAbstain,
      sourceUrl: row.sourceUrl,
      ...(kind.etape === "CENSURE_49_3" && isEngagementTitle(row.engagementTitle)
        ? { engagementTitle: row.engagementTitle }
        : {}),
    });
    total += 1;
    // The engagement decides the text of a censure motion, and its dossier link can lag behind
    // (four motions of 2026-12-18 were linked to the housing bill): that dossier only stands for
    // the text when its own title names it.
    const motionDossier =
      kind.etape === "CENSURE_49_3" && row.dossierOfficialTitle
        ? classifyBudgetDossier(row.dossierOfficialTitle)
        : null;
    const dossierIsTheText =
      kind.etape !== "CENSURE_49_3" ||
      (motionDossier?.texte === kind.texte && motionDossier.year === year);
    if (
      !entry.dossier &&
      dossierIsTheText &&
      row.dossierSlug &&
      row.dossierTitle &&
      row.dossierStatus
    ) {
      entry.dossier = {
        slug: row.dossierSlug,
        title: row.dossierTitle,
        status: row.dossierStatus,
        constitutionalDecision: toConstitutionalDecision(row.ccConclusion),
      };
    }
  }

  return { year, textes: [...textes.values()], total };
}

/**
 * Most recent structuring vote of the year: the date the page last changed, for the sitemap and
 * the structured data. Null before the first vote.
 */
export function latestBudgetDecisionDate(data: BudgetData): Date | null {
  const times = data.textes.flatMap((t) => t.decisions.map((d) => d.votingDate.getTime()));
  return times.length > 0 ? new Date(Math.max(...times)) : null;
}

export async function getBudgetData(year: number): Promise<BudgetData> {
  "use cache";
  cacheTag("votes");
  cacheLife("synced");

  return buildBudgetData(await queryDecisionRows(year), year);
}

export interface PoliticianBudgetVote {
  decision: BudgetDecision;
  /** Null when the person sat in the chamber that day and the chamber recorded no vote for them. */
  position: VotePosition | null;
}

interface MandatePeriod {
  type: string;
  startDate: Date;
  endDate: Date | null;
}

const CHAMBER_MANDATE: Record<Chamber, string> = { AN: "DEPUTE", SENAT: "SENATEUR" };

function satIn(chamber: Chamber, date: Date, mandates: MandatePeriod[]): boolean {
  const day = date.getTime();
  return mandates.some(
    (m) =>
      m.type === CHAMBER_MANDATE[chamber] &&
      m.startDate.getTime() <= day &&
      (m.endDate === null || m.endDate.getTime() >= day)
  );
}

/**
 * The decisions a person could vote on: those of their chamber, taken while they held the mandate.
 * A decision of the other chamber, or taken before they arrived or after they left, is left out
 * rather than shown as a missing vote. A recorded vote is always kept, whatever the mandate dates
 * say. A censure motion is shown only to those who voted for it. Pure, exported for the tests.
 */
export function buildPoliticianBudgetVotes(
  decisions: BudgetDecision[],
  positions: ReadonlyMap<string, VotePosition>,
  mandates: MandatePeriod[]
): PoliticianBudgetVote[] {
  const rows: PoliticianBudgetVote[] = [];
  for (const decision of decisions) {
    const position = positions.get(decision.id) ?? null;
    // A censure motion records only the votes for it: no position there is not a missing vote.
    if (position === null && decision.etape === "CENSURE_49_3") continue;
    if (position === null && !satIn(decision.chamber, decision.votingDate, mandates)) continue;
    rows.push({ decision, position });
  }
  return rows;
}

/** Empty for anyone who sat in neither chamber during the year's budget debate. */
export async function getPoliticianBudgetVotes(
  politicianId: string,
  year: number
): Promise<PoliticianBudgetVote[]> {
  "use cache";
  cacheTag("votes");
  cacheLife("synced");

  const data = await getBudgetData(year);
  const decisions = data.textes.flatMap((t) => t.decisions);
  if (decisions.length === 0) return [];

  const mandates = await db.mandate.findMany({
    where: { politicianId, type: { in: ["DEPUTE", "SENATEUR"] } },
    select: { type: true, startDate: true, endDate: true },
  });
  if (mandates.length === 0) return [];

  const votes = await db.vote.findMany({
    where: { politicianId, scrutinId: { in: decisions.map((d) => d.id) } },
    select: { scrutinId: true, position: true },
  });
  const positions = new Map(votes.map((v) => [v.scrutinId, v.position]));

  return buildPoliticianBudgetVotes(decisions, positions, mandates).sort(
    (a, b) => a.decision.votingDate.getTime() - b.decision.votingDate.getTime()
  );
}
