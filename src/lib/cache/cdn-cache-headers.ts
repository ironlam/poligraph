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
 * One copy serves every visitor, so the page must not vary with the user agent. Next.js puts
 * the metadata (title, description, canonical) in `<head>` for the crawlers listed in
 * `htmlLimitedBots` and streams it into `<body>` for everyone else. The proxy therefore appends
 * `BLOCKING_METADATA_UA_MARKER` to the user agent of these pages, a token that
 * `htmlLimitedBots` matches: every render, browser or crawler, puts the metadata in `<head>`,
 * as the ISR copy of the page did.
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

const COMMUNE_PAGE_PATH = /^\/territoires\/communes\/[^/]+\/?$/;

/** The pages served from the CDN cache: one copy for every visitor. */
export function isCdnCachedPage(pathname: string): boolean {
  return COMMUNE_PAGE_PATH.test(pathname);
}

/** Matched by `htmlLimitedBots` in next.config.ts. */
export const BLOCKING_METADATA_UA_MARKER = "poligraph-blocking-metadata";

/** The user agent Next.js reads for a CDN-cached page: always the HTML-limited form. */
export function withBlockingMetadataMarker(userAgent: string | null): string {
  return userAgent ? `${userAgent} ${BLOCKING_METADATA_UA_MARKER}` : BLOCKING_METADATA_UA_MARKER;
}
