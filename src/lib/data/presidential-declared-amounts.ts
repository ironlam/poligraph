import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type {
  MeasureBudgetEffectNature,
  MeasureSourceKind,
  ThemeCategory,
} from "@/generated/prisma";
import { THEME_CATEGORY_LABELS } from "@/config/labels";
import { db } from "@/lib/db";
import { BUDGET_EFFECT_NATURES } from "@/lib/presidentielle/budget-effect-natures";
import {
  citesEuroAmount,
  EURO_AMOUNT_PREFILTER_TERMS,
} from "@/lib/presidentielle/declared-amounts";
import { pickMeasureSource } from "@/lib/presidentielle/measure-source";
import { THEMES_IN_ORDER } from "@/lib/presidentielle/themes";
import {
  getLatestPresidentialReviewDate,
  getPublicCurrentMeasureCountsByCandidacy,
  getPublicMeasuresContainingTerms,
  type PublicMeasureBudgetEffect,
  type PublicTextMatchMeasure,
} from "./measures";
import { getPublicPresidentialCandidates } from "./presidential-candidates-public";

export type DeclaredAmountMeasure = {
  id: string;
  slug: string;
  text: string;
  theme: ThemeCategory;
  themeLabel: string;
  sourceUrl: string | null;
  sourceKind: MeasureSourceKind | null;
  sourcePublishedAt: Date | null;
  /** What the wording announces for public accounts, once a human validated it. */
  budgetEffect: PublicMeasureBudgetEffect | null;
};

export type DeclaredAmountsCandidate = {
  candidacyId: string;
  name: string;
  /** Slug of the candidate fiche. */
  slug: string;
  partyLabel: string | null;
  accentColor: string | null;
  /** Currently defended measures published for this candidacy, amounts or not. */
  publishedMeasureCount: number;
  /** Those of them whose wording cites an amount in euros, in the order of the themes. */
  measures: DeclaredAmountMeasure[];
  /**
   * How many of `measures` carry each validated label, or null while one of them is still
   * unreviewed. All or nothing, for every candidacy alike: a partial tally would describe how far
   * our review went, not what the programme announces.
   */
  labelCounts: Array<{ nature: MeasureBudgetEffectNature; count: number }> | null;
};

export type PresidentialDeclaredAmounts = {
  /**
   * Every running candidacy with a published programme, by surname. One with no amount stays in
   * the list with an empty `measures`: leaving it out would read as a programme we never covered.
   */
  candidates: DeclaredAmountsCandidate[];
  citingMeasureCount: number;
  lastReviewedAt: Date | null;
};

const THEME_RANK = new Map<ThemeCategory, number>(
  THEMES_IN_ORDER.map((theme, index) => [theme, index])
);

function toDeclaredAmountMeasure(measure: PublicTextMatchMeasure): DeclaredAmountMeasure {
  const source = pickMeasureSource(measure.sources);
  return {
    id: measure.id,
    slug: measure.slug,
    text: measure.text,
    theme: measure.theme,
    themeLabel: THEME_CATEGORY_LABELS[measure.theme],
    sourceUrl: source?.url ?? null,
    sourceKind: source?.sourceKind ?? null,
    sourcePublishedAt: source?.publishedAt ?? null,
    budgetEffect: measure.budgetEffect,
  };
}

function countLabels(measures: DeclaredAmountMeasure[]): DeclaredAmountsCandidate["labelCounts"] {
  if (measures.length === 0 || measures.some((measure) => measure.budgetEffect === null)) {
    return null;
  }
  return BUDGET_EFFECT_NATURES.flatMap((nature) => {
    const count = measures.filter((measure) => measure.budgetEffect?.nature === nature).length;
    return count > 0 ? [{ nature, count }] : [];
  });
}

/**
 * Plain async so the grouping stays integration-testable; the cached wrapper below is what a
 * page calls.
 */
export async function loadPresidentialDeclaredAmounts(
  electionId: string,
  electionSlug: string
): Promise<PresidentialDeclaredAmounts> {
  const [candidates, counts, containing, lastReviewedAt] = await Promise.all([
    getPublicPresidentialCandidates(electionSlug),
    getPublicCurrentMeasureCountsByCandidacy(electionId),
    getPublicMeasuresContainingTerms(electionId, EURO_AMOUNT_PREFILTER_TERMS),
    getLatestPresidentialReviewDate(electionId),
  ]);

  const byCandidacy = new Map<string, DeclaredAmountMeasure[]>();
  for (const measure of containing) {
    // The database only narrows; the rule decides, so the page and its tests share one definition.
    if (!citesEuroAmount(measure.text)) continue;
    const list = byCandidacy.get(measure.candidacyId) ?? [];
    list.push(toDeclaredAmountMeasure(measure));
    byCandidacy.set(measure.candidacyId, list);
  }

  // `candidates` arrives by surname. Measures keep the order of the themes, then the order they
  // entered the corpus: the sort is stable, and the read is ordered by creation.
  const rows = candidates.flatMap((candidate): DeclaredAmountsCandidate[] => {
    const publishedMeasureCount = counts.get(candidate.id) ?? 0;
    if (
      candidate.politicianSlug === null ||
      candidate.status === "RETIRE" ||
      publishedMeasureCount === 0
    ) {
      return [];
    }
    const measures = [...(byCandidacy.get(candidate.id) ?? [])].sort(
      (a, b) =>
        (THEME_RANK.get(a.theme) ?? THEME_RANK.size) - (THEME_RANK.get(b.theme) ?? THEME_RANK.size)
    );
    return [
      {
        candidacyId: candidate.id,
        name: candidate.candidateName,
        slug: candidate.politicianSlug,
        partyLabel: candidate.partyLabel,
        accentColor: candidate.accentColor,
        publishedMeasureCount,
        measures,
        labelCounts: countLabels(measures),
      },
    ];
  });

  return {
    candidates: rows,
    citingMeasureCount: rows.reduce((total, row) => total + row.measures.length, 0),
    lastReviewedAt,
  };
}

async function getPresidentialDeclaredAmountsCached(
  electionId: string,
  electionSlug: string
): Promise<PresidentialDeclaredAmounts> {
  "use cache";
  cacheLife("synced");
  cacheTag(`election-measures:${electionId}`, `election-candidacies:${electionId}`);
  return loadPresidentialDeclaredAmounts(electionId, electionSlug);
}

export async function getPresidentialDeclaredAmounts(
  electionSlug: string
): Promise<PresidentialDeclaredAmounts | null> {
  const election = await db.election.findUnique({
    where: { slug: electionSlug },
    select: { id: true },
  });
  if (election === null) return null;
  return getPresidentialDeclaredAmountsCached(election.id, electionSlug);
}
