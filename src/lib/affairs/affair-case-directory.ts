/**
 * How the dossiers communs (#1479) reach the reader as their number grows.
 *
 * The /affaires landing shows a fixed handful above the affairs, so the list of affairs never
 * moves down when a case is added: every case beyond it lives on /affaires/dossiers. Measured on
 * 2026-12-07: 6 public cases for 625 affairs, all created in the week before.
 */

/** Cases shown on the /affaires landing: one row of three tiles on a wide screen. */
export const FEATURED_AFFAIR_CASES = 3;

/**
 * Above this many cases the directory stops being one page of links. Each case is one light row
 * (title and count, about 150 bytes of HTML), so 400 rows weigh some 60 KB before compression.
 * Past it, split the directory by initial letter, never by `?page=`: robots.txt blocks `?page=`,
 * so a paginated directory would hide cases from crawlers (AGENTS.md, "A link exists only in the
 * server HTML").
 */
export const AFFAIR_CASE_DIRECTORY_ONE_PAGE_MAX = 400;

interface CaseCount {
  slug: string;
  title: string;
  publicFicheCount: number;
}

/**
 * The featured cases: those gathering the most public fiches, a count anyone can check, the same
 * rule for every case. Ties keep the directory's alphabetical order (the sort is stable).
 */
export function pickFeaturedAffairCases<T extends CaseCount>(
  cases: readonly T[],
  limit = FEATURED_AFFAIR_CASES
): T[] {
  return [...cases].sort((a, b) => b.publicFicheCount - a.publicFicheCount).slice(0, limit);
}

/**
 * The directory leads somewhere worth indexing only when at least one case page is itself
 * indexable. Shared by the page and the sitemap.
 */
export function isIndexableAffairCaseDirectory(cases: readonly { indexable: boolean }[]): boolean {
  return cases.some((c) => c.indexable);
}
