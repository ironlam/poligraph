/**
 * Pages rendered per request whose response Vercel's CDN may keep, instead of the ISR cache.
 *
 * Why: an ISR entry is billed on every write (8 KB units for the HTML, the RSC payload and the
 * segment files), and the long tail of commune pages is written again on almost every robot
 * visit, since most communes are read less than once a month. The CDN cache is free to write
 * and to read. It is best effort (minutes to hours, per region), which suits pages that are
 * read rarely: a missed entry costs one render, like an ISR miss, but no write.
 *
 * `Vercel-CDN-Cache-Control` is read by Vercel's CDN only, takes precedence over the
 * `Cache-Control: private, no-store` that Next.js sets on dynamic pages, and is not forwarded
 * to browsers or other caches. Next.js keeps HTML and RSC responses apart with its `Vary`
 * header and the `_rsc` query parameter, both part of the CDN cache key.
 *
 * Freshness: `revalidateTag` does not purge this cache. A page may lag the database by up to
 * `max-age`, then is served stale for at most `stale-while-revalidate` while it re-renders in
 * the background. The data behind communes changes once a day at most.
 */

// Structural subset of Next's custom-route Header type.
type NextHeaderRule = {
  source: string;
  headers: Array<{ key: string; value: string }>;
};

export const COMMUNE_PAGE_SOURCE = "/territoires/communes/:code";

export const COMMUNE_CDN_CACHE_CONTROL = "max-age=86400, stale-while-revalidate=86400";

export const COMMUNE_CDN_CACHE_HEADERS: NextHeaderRule[] = [
  {
    source: COMMUNE_PAGE_SOURCE,
    headers: [{ key: "Vercel-CDN-Cache-Control", value: COMMUNE_CDN_CACHE_CONTROL }],
  },
];
