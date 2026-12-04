import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { observeRead } from "@/lib/telemetry/read-operations";
import type { MeasureSourceKind, ThemeCategory } from "@/generated/prisma";
import { THEME_CATEGORY_LABELS } from "@/config/labels";
import { orderComparisonMeasures } from "@/lib/presidentielle/comparison-order";
import { pickMeasureSource } from "@/lib/presidentielle/measure-source";
import { parseThemeSlug } from "@/lib/presidentielle/themes";
import { getPublicPresidentialCandidates } from "./presidential-candidates-public";
import {
  getPublicComparisonMeasureCounts,
  getPublicComparisonMeasurePage,
  getPublicMeasureSubtopicRollupsByElection,
  getPublicSubtopicComparisonMeasures,
  type PublicComparisonMeasure,
  type PublicMeasure,
} from "./measures";
import { getThemesIndex, loadThemesIndex } from "./themes-index";

const MAX_CANDIDATES = 3;
const MEASURES_PER_CANDIDATE = 6;
/** A subject is comparable once two candidacies carry a measure on it. */
const MIN_CANDIDACIES_PER_SUBJECT = 2;
/** The same number of measures for everyone: volumes differ too much to show them all. */
const SUBJECT_MEASURES_PER_CANDIDATE = 3;

export type PresidentialComparisonOption = {
  candidacyId: string;
  name: string;
  slug: string;
  partyLabel: string | null;
  accentColor: string | null;
};

export type PresidentialComparisonMeasure = {
  id: string;
  slug: string;
  text: string;
  sourceUrl: string | null;
  sourceKind: MeasureSourceKind | null;
  sourcePublishedAt: Date | null;
  subtopics: Array<{ slug: string; label: string }>;
  precision: PublicMeasure["precision"];
  qualifications: PublicMeasure["qualifications"];
  withdrawal: PublicMeasure["withdrawal"];
};

export type PresidentialComparisonCandidate = PresidentialComparisonOption & {
  measures: PresidentialComparisonMeasure[];
  totalMeasures: number;
  page: number;
  totalPages: number;
};

export type PresidentialComparisonSubject = {
  slug: string;
  label: string;
  theme: ThemeCategory;
  themeLabel: string;
};

export type PresidentialComparison = {
  candidateOptions: PresidentialComparisonOption[];
  themes: Array<{ code: ThemeCategory; slug: string; label: string }>;
  /** Comparable subjects, in the editorial order of the subtopics. */
  subjects: PresidentialComparisonSubject[];
  selectedTheme: { code: ThemeCategory; slug: string; label: string } | null;
  /** Set when the comparison is narrowed to one subject; `selectedTheme` is then null. */
  selectedSubject: PresidentialComparisonSubject | null;
  selectedCandidates: PresidentialComparisonCandidate[];
  lastReviewedAt: Date | null;
};

function toOption(candidate: {
  id: string;
  candidateName: string;
  politicianSlug: string | null;
  partyLabel: string | null;
  accentColor: string | null;
}): PresidentialComparisonOption | null {
  if (candidate.politicianSlug === null) return null;
  return {
    candidacyId: candidate.id,
    name: candidate.candidateName,
    slug: candidate.politicianSlug,
    partyLabel: candidate.partyLabel,
    accentColor: candidate.accentColor,
  };
}

function normalizeCandidateSlugs(slugs: string[]): string[] {
  return [...new Set(slugs.map((slug) => slug.trim()).filter(Boolean))].slice(0, MAX_CANDIDATES);
}

function normalizePage(value: number | undefined, totalPages: number): number {
  if (!Number.isSafeInteger(value) || !value || value < 1) return 1;
  return Math.min(value, totalPages);
}

async function getComparisonContext(
  electionId: string,
  electionSlug: string,
  theme: ThemeCategory
) {
  "use cache";
  cacheLife("synced");
  cacheTag(`election-measures:${electionId}`, `election-candidacies:${electionId}`);
  return observeRead("presidential.comparison.context.load", async () => {
    const [candidates, themesIndex, counts] = await Promise.all([
      getPublicPresidentialCandidates(electionSlug),
      loadThemesIndex(electionId, electionSlug),
      getPublicComparisonMeasureCounts(electionId, theme),
    ]);
    return { candidates, themesIndex, counts };
  });
}

async function getComparisonPage(
  electionId: string,
  candidacyId: string,
  theme: ThemeCategory,
  page: number
): Promise<PresidentialComparisonMeasure[]> {
  "use cache";
  cacheLife("synced");
  cacheTag(`election-measures:${electionId}`, `election-candidacies:${electionId}`);
  return observeRead("presidential.comparison.page.load", async () => {
    const measures = await getPublicComparisonMeasurePage({
      electionId,
      candidacyId,
      theme,
      skip: (page - 1) * MEASURES_PER_CANDIDATE,
      take: MEASURES_PER_CANDIDATE,
    });
    return measures.map(toComparisonMeasure);
  });
}

function toComparisonMeasure({
  sources,
  candidacyId: _candidacyId,
  ...measure
}: PublicComparisonMeasure): PresidentialComparisonMeasure {
  const source = pickMeasureSource(sources);
  return {
    ...measure,
    sourceUrl: source?.url ?? null,
    sourceKind: source?.sourceKind ?? null,
    sourcePublishedAt: source?.publishedAt ?? null,
  };
}

async function getComparisonSubjects(electionId: string): Promise<PresidentialComparisonSubject[]> {
  "use cache";
  cacheLife("synced");
  cacheTag(`election-measures:${electionId}`, `election-candidacies:${electionId}`);
  return observeRead("presidential.comparison.subjects.load", async () => {
    const rollups = await getPublicMeasureSubtopicRollupsByElection(electionId);
    return rollups
      .filter((rollup) => rollup.candidacyCount >= MIN_CANDIDACIES_PER_SUBJECT)
      .map((rollup) => ({
        slug: rollup.slug,
        label: rollup.label,
        theme: rollup.theme,
        themeLabel: THEME_CATEGORY_LABELS[rollup.theme],
      }));
  });
}

/**
 * The measures shown per candidacy on one subject, with the total they were chosen from.
 * Only known public candidacy IDs, sorted, and a validated subtopic slug enter the cache key.
 */
async function getSubjectComparison(
  electionId: string,
  subtopicSlug: string,
  candidacyIds: string[]
): Promise<Record<string, { totalMeasures: number; measures: PresidentialComparisonMeasure[] }>> {
  "use cache";
  cacheLife("synced");
  cacheTag(`election-measures:${electionId}`, `election-candidacies:${electionId}`);
  return observeRead("presidential.comparison.subject.load", async () => {
    const measures = await getPublicSubtopicComparisonMeasures({
      electionId,
      candidacyIds,
      subtopicSlug,
    });
    return Object.fromEntries(
      candidacyIds.map((candidacyId) => {
        const own = measures.filter((measure) => measure.candidacyId === candidacyId);
        return [
          candidacyId,
          {
            totalMeasures: own.length,
            measures: orderComparisonMeasures(own)
              .slice(0, SUBJECT_MEASURES_PER_CANDIDATE)
              .map(toComparisonMeasure),
          },
        ];
      })
    );
  });
}

/**
 * One public comparison read. Callers provide URL-shaped values and receive only validated,
 * published content in the repository's alphabetical candidacy order.
 *
 * A subject (subtopic) narrows the comparison to the few measures that answer each other and
 * wins over a theme when both are given. A theme keeps the wide, paginated view.
 */
export async function getPresidentialComparison({
  electionSlug,
  candidateSlugs,
  themeSlug,
  subjectSlug,
  candidatePages = {},
}: {
  electionSlug: string;
  candidateSlugs: string[];
  themeSlug?: string;
  subjectSlug?: string;
  candidatePages?: Record<string, number>;
}): Promise<PresidentialComparison | null> {
  const election = await db.election.findUnique({
    where: { slug: electionSlug },
    select: { id: true },
  });
  if (election === null) return null;

  const selected = new Set(normalizeCandidateSlugs(candidateSlugs));
  const toOptions = (candidates: Parameters<typeof toOption>[0][]) =>
    candidates
      .map(toOption)
      .filter((candidate): candidate is PresidentialComparisonOption => candidate !== null);
  const toThemes = (
    themes: Array<{ theme: ThemeCategory; slug: string; label: string; publishable: boolean }>
  ) =>
    themes
      .filter((item) => item.publishable)
      .map((item) => ({ code: item.theme, slug: item.slug, label: item.label }));

  const theme = themeSlug && !subjectSlug ? parseThemeSlug(themeSlug) : null;
  if (theme !== null) {
    const [{ candidates, themesIndex, counts }, subjects] = await Promise.all([
      getComparisonContext(election.id, electionSlug, theme),
      getComparisonSubjects(election.id),
    ]);
    const subject = themesIndex.themes.find((item) => item.theme === theme);
    if (!subject?.publishable) return null;

    const candidateOptions = toOptions(candidates);
    const selectedCandidates = await Promise.all(
      candidateOptions
        .filter((option) => selected.has(option.slug))
        .map(async (option) => {
          const totalMeasures = counts.get(option.candidacyId) ?? 0;
          const totalPages = Math.max(1, Math.ceil(totalMeasures / MEASURES_PER_CANDIDATE));
          const page = normalizePage(candidatePages[option.slug], totalPages);
          // Only known public candidacy IDs and clamped pages enter the cache key.
          const measures =
            totalMeasures === 0
              ? []
              : await getComparisonPage(election.id, option.candidacyId, theme, page);
          return { ...option, measures, totalMeasures, page, totalPages };
        })
    );

    return {
      candidateOptions,
      themes: toThemes(themesIndex.themes),
      subjects,
      selectedTheme: { code: theme, slug: themeSlug!, label: THEME_CATEGORY_LABELS[theme] },
      selectedSubject: null,
      selectedCandidates,
      lastReviewedAt: subject.lastReviewedAt,
    };
  }

  const [candidates, themesIndex, subjects] = await Promise.all([
    getPublicPresidentialCandidates(electionSlug),
    getThemesIndex(electionSlug),
    getComparisonSubjects(election.id),
  ]);
  if (themesIndex === null) return null;
  const selectedSubject = subjectSlug
    ? (subjects.find((subject) => subject.slug === subjectSlug) ?? null)
    : null;
  // An unknown subject, or one too thin to compare, is not a page.
  if (subjectSlug && selectedSubject === null) return null;

  const selectedOptions = toOptions(candidates).filter((candidate) => selected.has(candidate.slug));
  const bySubject =
    selectedSubject === null || selectedOptions.length === 0
      ? {}
      : await getSubjectComparison(
          election.id,
          selectedSubject.slug,
          selectedOptions.map((option) => option.candidacyId).sort()
        );

  return {
    candidateOptions: toOptions(candidates),
    themes: toThemes(themesIndex.themes),
    subjects,
    selectedTheme: null,
    selectedSubject,
    selectedCandidates: selectedOptions.map((candidate) => ({
      ...candidate,
      measures: bySubject[candidate.candidacyId]?.measures ?? [],
      totalMeasures: bySubject[candidate.candidacyId]?.totalMeasures ?? 0,
      page: 1,
      totalPages: 1,
    })),
    lastReviewedAt: null,
  };
}
