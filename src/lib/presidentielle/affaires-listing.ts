/**
 * Address of the presidential affairs listing: its sorts and the URL each filter state maps to.
 * Pure on purpose, so the page, the filter bar, the proxy and the tests share one definition.
 */

import { PRESIDENTIAL_AFFAIRS_FILTER_KEYS } from "@/lib/seo/listing-filters";
import { hasActiveListingFilter } from "@/lib/seo/listing-robots";

export const PRESIDENTIAL_AFFAIRS_PATH = "/elections/presidentielle-2027/affaires-judiciaires";

export const PRESIDENTIAL_AFFAIRS_SORTS = ["recentes", "anciennes", "candidat"] as const;
export type PresidentialAffairsSort = (typeof PRESIDENTIAL_AFFAIRS_SORTS)[number];
export const DEFAULT_PRESIDENTIAL_AFFAIRS_SORT: PresidentialAffairsSort = "recentes";

export const PRESIDENTIAL_AFFAIRS_SORT_LABELS: Record<PresidentialAffairsSort, string> = {
  recentes: "Plus récentes",
  anciennes: "Plus anciennes",
  candidat: "Par candidat",
};

export function parsePresidentialAffairsSort(raw: string | undefined): PresidentialAffairsSort {
  return (PRESIDENTIAL_AFFAIRS_SORTS as readonly string[]).includes(raw ?? "")
    ? (raw as PresidentialAffairsSort)
    : DEFAULT_PRESIDENTIAL_AFFAIRS_SORT;
}

export function parsePresidentialAffairsPage(raw: string | undefined): number {
  const page = Number(raw);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export type PresidentialAffairsState = {
  candidat: string | null;
  tri: PresidentialAffairsSort;
  page?: number;
};

/** Defaults stay out of the URL so the bare listing keeps a single indexable address. */
export function buildPresidentialAffairsHref({ candidat, tri, page }: PresidentialAffairsState) {
  const params = new URLSearchParams();
  if (candidat) params.set("candidat", candidat);
  if (tri !== DEFAULT_PRESIDENTIAL_AFFAIRS_SORT) params.set("tri", tri);
  if (page && page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `${PRESIDENTIAL_AFFAIRS_PATH}?${qs}` : PRESIDENTIAL_AFFAIRS_PATH;
}

/**
 * Internal route of the filtered, sorted or paginated views of the listing (#1572).
 *
 * Public URLs keep their query string (`?candidat=…&tri=…&page=…`). The listing page itself never
 * reads `searchParams`: that would render it on every request, whatever its `revalidate`. Instead
 * `src/proxy.ts` rewrites a URL that carries a view to `<path>/vue/<candidat>/<tri>/<page>`, an
 * ISR route cached per view. The rewrite is internal: the address bar and the canonical keep the
 * public form. Same pattern as the commune lists of the department pages (departement-communes.ts).
 */
export const PRESIDENTIAL_AFFAIRS_VIEW_PATH = `${PRESIDENTIAL_AFFAIRS_PATH}/vue`;

/** Candidate segment of the internal route when no candidate is selected. */
export const ALL_CANDIDATES_SEGMENT = "tous";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG_LENGTH = 100;
// Twenty affairs a page: two digits leave room for 1 980 affairs before this needs to move.
const PAGE_PATTERN = /^[1-9][0-9]?$/;

function isSlug(value: string): boolean {
  return value.length <= MAX_SLUG_LENGTH && SLUG_PATTERN.test(value);
}

/**
 * Internal path for a public listing URL that carries a view, or null for the bare listing.
 * Every key of the view is normalised to a bounded value (an unknown sort to the default, a page
 * that cannot exist to 1, a malformed candidate to "all"), so arbitrary queries never multiply
 * the cached entries. A well-formed but unknown candidate reaches the route, which answers 404.
 */
export function presidentialAffairsRewritePath(
  pathname: string,
  searchParams: URLSearchParams
): string | null {
  if (pathname !== PRESIDENTIAL_AFFAIRS_PATH) return null;
  const candidat = searchParams.get("candidat")?.trim() || undefined;
  const tri = searchParams.get("tri") ?? undefined;
  const page = searchParams.get("page") ?? undefined;
  if (!hasActiveListingFilter({ candidat, tri, page }, PRESIDENTIAL_AFFAIRS_FILTER_KEYS)) {
    return null;
  }

  const candidatSegment = candidat && isSlug(candidat) ? candidat : ALL_CANDIDATES_SEGMENT;
  const pageSegment = page && PAGE_PATTERN.test(page) ? page : "1";
  return `${PRESIDENTIAL_AFFAIRS_VIEW_PATH}/${candidatSegment}/${parsePresidentialAffairsSort(tri)}/${pageSegment}`;
}

/** Reads the internal segments back. Null when they designate no view of the listing. */
export function parsePresidentialAffairsSegments(
  candidat: string,
  tri: string,
  page: string
): Required<PresidentialAffairsState> | null {
  if (candidat !== ALL_CANDIDATES_SEGMENT && !isSlug(candidat)) return null;
  if (!(PRESIDENTIAL_AFFAIRS_SORTS as readonly string[]).includes(tri)) return null;
  if (!PAGE_PATTERN.test(page)) return null;
  return {
    candidat: candidat === ALL_CANDIDATES_SEGMENT ? null : candidat,
    tri: tri as PresidentialAffairsSort,
    page: Number(page),
  };
}
