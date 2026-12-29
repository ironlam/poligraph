/**
 * Pages rendered per request whose response Vercel's CDN may keep, instead of the ISR cache.
 *
 * Why: an ISR entry is written to durable storage on every render (HTML, RSC payload and
 * segment files), and the long tail of territorial pages is written again on almost every
 * robot visit, since most of them are read rarely, and in full after every deployment, which
 * starts with an empty ISR cache. The CDN cache keeps no durable copy. It is best effort
 * (minutes to hours, per region), which suits pages that are read rarely: a missed entry costs
 * one render, like an ISR miss, but no write.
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
 * the background. The data behind the territorial pages changes once a day at most. A page that
 * must follow the syncs carries a `cdnTag`, sent as `Vercel-Cache-Tag`: `revalidateTags` and
 * `invalidateEntity` (src/lib/cache.ts) delete it from the CDN when one of the cache tags its
 * data readers carry is purged.
 */

// Structural subset of Next's custom-route Header type.
type NextHeaderRule = {
  source: string;
  headers: Array<{ key: string; value: string }>;
};

/**
 * CDN tag of the scrutin pages (/parlement/votes/:slug, scrutins and days of votes). Deleted by
 * src/lib/cache.ts when "votes" or another cache tag read by those pages is purged.
 */
export const SCRUTIN_PAGE_CDN_TAG = "page:scrutins";

/**
 * CDN tag of the pages of one commune (/territoires/communes/<segment> and its sub-pages), built
 * from the address segment as requested: `commune-page-brest-29019`. Deleted by
 * `purgeCommunePages` (src/lib/cache.ts) after a sourced correction of that commune, so a mayor
 * or an annulment entered in the admin shows at once instead of after a day.
 */
export const COMMUNE_PAGE_CDN_TAG_PREFIX = "commune-page-";

/** Same, for the municipal results page of a commune, addressed by its INSEE code. */
export const MUNICIPALES_COMMUNE_CDN_TAG_PREFIX = "municipales-commune-";

/**
 * The long tail of territorial pages: one page per commune, canton or intercommunality, read
 * rarely and mostly by robots. Each entry pairs the custom-route `source` that sets the CDN
 * header with the pattern the proxy uses to mark the user agent: both must cover the same pages.
 *
 * The scrutin pages are the same shape: one page per scrutin (or per day of votes), written
 * once by the vote sync, then read rarely. Their copy is deleted with the sync that changes them
 * (`SCRUTIN_PAGE_CDN_TAG`).
 *
 * Kept out on purpose: listings, hubs and every page that shows judicial affairs or the 2027
 * presidential election. A depublished affair must leave every page at once (AGENTS.md,
 * principe 9), which only the ISR cache guarantees today.
 */
const CDN_CACHED_PAGES: ReadonlyArray<{ source: string; path: RegExp; cdnTag?: string }> = [
  {
    source: "/territoires/communes/:code",
    path: /^\/territoires\/communes\/[^/]+\/?$/,
    cdnTag: `${COMMUNE_PAGE_CDN_TAG_PREFIX}:code`,
  },
  {
    source: "/territoires/communes/:code/:suite(budget|elections|decisions)",
    path: /^\/territoires\/communes\/[^/]+\/(?:budget|elections|decisions)\/?$/,
    cdnTag: `${COMMUNE_PAGE_CDN_TAG_PREFIX}:code`,
  },
  {
    source:
      "/elections/:scrutin(municipales-2014|municipales-2020|municipales-2026)/communes/:code",
    path: /^\/elections\/municipales-(?:2014|2020|2026)\/communes\/[^/]+\/?$/,
    cdnTag: `${MUNICIPALES_COMMUNE_CDN_TAG_PREFIX}:code`,
  },
  { source: "/territoires/cantons/:slug", path: /^\/territoires\/cantons\/[^/]+\/?$/ },
  {
    source: "/territoires/intercommunalites/:slug",
    path: /^\/territoires\/intercommunalites\/[^/]+\/?$/,
  },
  {
    source: "/territoires/intercommunalites/:slug/budget",
    path: /^\/territoires\/intercommunalites\/[^/]+\/budget\/?$/,
  },
  {
    source: "/parlement/votes/:slug",
    path: /^\/parlement\/votes\/[^/]+\/?$/,
    cdnTag: SCRUTIN_PAGE_CDN_TAG,
  },
];

export const CDN_CACHED_PAGE_SOURCES: readonly string[] = CDN_CACHED_PAGES.map((p) => p.source);

export const CDN_PAGE_CACHE_CONTROL = "max-age=86400, stale-while-revalidate=86400";

export const CDN_PAGE_CACHE_HEADERS: NextHeaderRule[] = CDN_CACHED_PAGES.map(
  ({ source, cdnTag }) => ({
    source,
    headers: [
      { key: "Vercel-CDN-Cache-Control", value: CDN_PAGE_CACHE_CONTROL },
      ...(cdnTag ? [{ key: "Vercel-Cache-Tag", value: cdnTag }] : []),
    ],
  })
);

/** The pages served from the CDN cache: one copy for every visitor. */
export function isCdnCachedPage(pathname: string): boolean {
  return CDN_CACHED_PAGES.some(({ path }) => path.test(pathname));
}

/** Matched by `htmlLimitedBots` in next.config.ts. */
export const BLOCKING_METADATA_UA_MARKER = "poligraph-blocking-metadata";

/** The user agent Next.js reads for a CDN-cached page: always the HTML-limited form. */
export function withBlockingMetadataMarker(userAgent: string | null): string {
  return userAgent ? `${userAgent} ${BLOCKING_METADATA_UA_MARKER}` : BLOCKING_METADATA_UA_MARKER;
}
