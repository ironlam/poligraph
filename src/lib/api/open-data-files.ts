/**
 * Files of the ODbL datasets published on data.gouv.fr (LEGAL.md §8.3), as the dataset pages link
 * them: path and query string, exactly.
 *
 * The data.gouv.fr link checker and its preview download these URLs from a few addresses, several
 * files in a row. Under the per-IP quota of the `export` tier (5 per minute), the checker got a 429
 * and marked a file unavailable. These URLs get their own, wider quota (`opendata` tier in
 * src/proxy.ts), and only in this exact form:
 *
 * - each route answers with a 24 h CDN cache (`withCache(..., "export")`), so an exact URL is a
 *   single cache entry, read from the database at most once a day whatever the traffic;
 * - any other query string (another limit, a filter, a cache-busting parameter) is a new cache
 *   entry, so it keeps the `export` quota.
 *
 * Changing a file here means changing its link on data.gouv.fr, and the other way round.
 */
export const OPEN_DATA_FILES: ReadonlyArray<{ path: string; search: string }> = [
  { path: "/api/export/identifiants", search: "" },
  // Without `limit`, the export stops at 10,000 rows: the dataset has more scrutins than that.
  { path: "/api/export/votes", search: "?limit=50000" },
  { path: "/api/export/gouvernements/personnes", search: "" },
  { path: "/api/export/gouvernements/fonctions", search: "" },
];

/**
 * Whether a request targets one of the published files. `search` is the raw query string with its
 * leading `?` (`request.nextUrl.search`), compared as is: `?limit=50000&x=1` or `?LIMIT=50000`
 * is another cache entry, so it does not match.
 */
export function isOpenDataFile(pathname: string, search: string): boolean {
  return OPEN_DATA_FILES.some((file) => file.path === pathname && file.search === search);
}
