import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";
import { SITE_URL, SITE_HOSTNAME } from "./src/config/site";
import { assertProductionEnv } from "./src/config/env/schema";
import { OG_IMAGE_NOINDEX_HEADERS } from "./src/lib/seo/og-image-robots";
import { API_NOINDEX_HEADERS } from "./src/lib/seo/api-robots";
import { NEXT_STATIC_NOINDEX_HEADERS } from "./src/lib/seo/next-static-robots";
import { LISTING_VARIANT_NOINDEX_HEADERS } from "./src/lib/seo/listing-variant-robots";
import { CDN_PAGE_CACHE_HEADERS } from "./src/lib/cache/cdn-cache-headers";
import { buildSecurityHeaders } from "./src/lib/security-headers";

// A production build that lacks a variable the site cannot run without stops here, so the previous
// deployment stays live. Every other build (preview, CI, local) goes on with whatever it has.
if (process.env.VERCEL_ENV === "production") assertProductionEnv(process.env);

const LEGACY_STATS_REDIRECTS = [
  ["factchecks", "/statistiques/factchecks"],
  ["legislatif", "/statistiques/legislatif"],
  ["participation", "/statistiques/participation"],
] as const;

/**
 * Every user agent gets its metadata (title, description, canonical) in `<head>`.
 *
 * Next 16 streams the metadata of a page rendered per request into `<body>` for any user agent
 * outside this pattern, Googlebot included: the government pages then served their canonical
 * outside `<head>`, where Google ignores it. A page kept in the CDN cache also serves one copy to
 * every visitor, so its render must not depend on who asked first. Matching every user agent
 * covers both without the proxy rewriting requests: the proxy runs before the CDN cache and is
 * billed on each request it matches (see `config` in src/proxy.ts). Prerendered and ISR pages
 * already had their metadata in `<head>`; a page rendered per request now waits for
 * `generateMetadata` before its first byte.
 */
export const HTML_LIMITED_BOTS = /.*/;

const nextConfig: NextConfig = {
  htmlLimitedBots: HTML_LIMITED_BOTS,
  serverExternalPackages: ["jsdom"],
  staticPageGenerationTimeout: 120,
  // Content syncs at most once a day and is invalidated on-demand via
  // revalidateTag (daily sync + admin edits), so the time-based ISR window is a
  // 24h backstop rather than the driver of freshness. The built-in "minutes"
  // profile (revalidate 60s) was regenerating the whole long-tail every minute
  // on crawler traffic, which dominated ISR write cost.
  // `expire` is how long an entry may go without traffic before the next request rebuilds it
  // synchronously, with a full ISR write since nothing is left to compare against. At 7 days most of
  // the long tail (communes, profiles, scrutins), crawled less often than weekly, was rewritten in
  // full on each visit. 30 days stays under the 31 days after which Vercel drops an unread ISR entry
  // anyway; past that, a visit serves the stale page once and refreshes it in the background, where
  // an unchanged result costs no write. Data changes still arrive through revalidateTag.
  cacheLife: {
    synced: { stale: 3600, revalidate: 86400, expire: 2_592_000 },
    // Newsletter feed (home block « À lire »): read again at most once an hour. The long expire
    // keeps the last good read served while Substack does not answer, so an outage neither empties
    // the block nor rewrites the page; the home page keeps its own, shorter, revalidate.
    newsletter: { stale: 300, revalidate: 3600, expire: 2_592_000 },
  },
  outputFileTracingIncludes: {
    "/territoires/departements/[slug]/opengraph-image": ["./public/data/departements.geojson"],
    "/elections/senatoriales-2026": ["./public/data/departements.geojson"],
    "/parlement/votes/[slug]/opengraph-image": ["./src/fonts/og/*.ttf"],
    "/parlement/groupes/[slug]/opengraph-image": ["./src/fonts/og/*.ttf"],
    "/parlement/groupes/[slug]/projets-gouvernementaux/opengraph-image": ["./src/fonts/og/*.ttf"],
  },
  experimental: {
    // Next 16.3 enables its TypeScript CLI subprocess by default. Its output capture is empty on
    // Node 24, which makes `next build` fail while the compiler itself is healthy. The installed
    // TypeScript 5 compiler API supports the same checks without that subprocess.
    useTypeScriptCli: false,
    useCache: true,
  },
  // The CI `typecheck` job runs `tsc --noEmit` on every pull request. Running the same check again
  // inside `next build` added about 100 s to every Vercel deployment, billed per build CPU minute.
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    remotePatterns: [
      // Assemblee nationale
      { protocol: "https", hostname: "www.assemblee-nationale.fr" },
      { protocol: "https", hostname: "www2.assemblee-nationale.fr" },
      { protocol: "https", hostname: "data.assemblee-nationale.fr" },
      // Senat
      { protocol: "https", hostname: "www.senat.fr" },
      { protocol: "https", hostname: "data.senat.fr" },
      // Wikimedia (Wikidata photos)
      { protocol: "https", hostname: "upload.wikimedia.org" },
      { protocol: "https", hostname: "commons.wikimedia.org" },
      // HATVP
      { protocol: "https", hostname: "www.hatvp.fr" },
      // European Parliament
      { protocol: "https", hostname: "**.europarl.europa.eu" },
      // Gouvernement
      { protocol: "https", hostname: "www.gouvernement.fr" },
      // NosDéputés / NosSénateurs
      { protocol: "https", hostname: "www.nosdeputes.fr" },
      { protocol: "https", hostname: "www.nossenateurs.fr" },
      // The senators photo sync uses the archived API host as its official fallback.
      { protocol: "https", hostname: "archive.nossenateurs.fr" },
      // data.gouv.fr (election photos)
      { protocol: "https", hostname: "www.data.gouv.fr" },
      { protocol: "https", hostname: "static.data.gouv.fr" },
      // Cover pictures of the newsletter articles (home block « À lire »): served by the image
      // optimizer, so the visitor's browser never asks Substack for anything before a click.
      { protocol: "https", hostname: "substackcdn.com", pathname: "/image/fetch/**" },
      // Vercel Blob (cached politician photos)
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
    ],
  },
  async headers() {
    const securityHeaders = buildSecurityHeaders(process.env.NODE_ENV === "development");

    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        source: "/api/docs",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type" },
        ],
      },
      // Keep auto-generated opengraph-image URLs out of the search index (they are
      // assets, not pages) while staying fetchable for social link previews.
      ...OG_IMAGE_NOINDEX_HEADERS,
      // Same reasoning for /api: machine endpoints, publicly fetchable, never a
      // search result. The human docs at /docs/api stay indexable.
      ...API_NOINDEX_HEADERS,
      // SEO: keep /_next/static/* build assets crawlable (Googlebot needs them to
      // render pages) but out of the index — same X-Robots-Tag pattern as the two
      // rules above. Does not touch Next's own immutable Cache-Control on these
      // files: different header key, so both are sent together.
      ...NEXT_STATIC_NOINDEX_HEADERS,
      // Filtered variants of a statically rendered listing: the page cannot read its query string,
      // the edge marks them noindex instead. See listing-variant-robots.ts.
      ...LISTING_VARIANT_NOINDEX_HEADERS,
      // The long tail of territorial pages is rendered per request and cached by the CDN, not by ISR.
      ...CDN_PAGE_CACHE_HEADERS,
    ];
  },
  async redirects() {
    return [
      // Redirect www to non-www (canonical domain)
      {
        source: "/:path*",
        has: [{ type: "host", value: `www.${SITE_HOSTNAME}` }],
        destination: `${SITE_URL}/:path*`,
        permanent: true,
      },
      {
        source: "/stats",
        destination: "/statistiques",
        permanent: true,
      },
      ...LEGACY_STATS_REDIRECTS.map(([tab, destination]) => ({
        source: "/statistiques",
        has: [{ type: "query" as const, key: "tab", value: tab }],
        destination,
        permanent: true,
      })),
      {
        source: "/api-docs",
        destination: "/docs/api",
        permanent: true,
      },
      {
        source: "/politique/:slug",
        destination: "/politiques/:slug",
        permanent: true,
      },
      {
        source: "/parti/:slug",
        destination: "/partis/:slug",
        permanent: true,
      },
      // The Parti socialiste page carried the slug of its parliamentary group.
      {
        source: "/partis/socialistes-et-apparentes",
        destination: "/partis/parti-socialiste",
        permanent: true,
      },
      {
        source: "/partis/socialistes-et-apparentes/programme",
        destination: "/partis/parti-socialiste/programme",
        permanent: true,
      },
      {
        source: "/affaires/parti/socialistes-et-apparentes",
        destination: "/affaires/parti/parti-socialiste",
        permanent: true,
      },
      // Fiches fusionnées (PG-001728 -> PG-001774).
      {
        source: "/politiques/sabrina-agresti-roubache",
        destination: "/politiques/sabrina-roubache",
        permanent: true,
      },
      {
        source: "/elections/presidentielle-2027/sujets/:path*",
        destination: "/elections/presidentielle-2027/themes/:path*",
        permanent: true,
      },
      {
        source: "/votes/:path*",
        destination: "/parlement/votes/:path*",
        statusCode: 308,
      },
      {
        source: "/assemblee/:path*",
        destination: "/parlement/dossiers/:path*",
        statusCode: 308,
      },
      {
        source: "/votes",
        destination: "/parlement/votes",
        statusCode: 308,
      },
      {
        source: "/assemblee",
        destination: "/parlement/dossiers",
        statusCode: 308,
      },
      // Departments moved under the Territoires section (#1052). Next appends the query string
      // (?lettre=, ?page=) to the destination; an unknown slug 404s at the new address.
      // The bare list has its own rule: with an empty `:path*` the wildcard leaves a trailing
      // slash, which costs a second hop.
      {
        source: "/departements",
        destination: "/territoires/departements",
        permanent: true,
      },
      {
        source: "/departements/:path*",
        destination: "/territoires/departements/:path*",
        permanent: true,
      },
      {
        source: "/partis/ensemble-pour-la-republique",
        destination: "/partis/renaissance",
        permanent: true,
      },
      // Affair slugs that leaked the "À vérifier" moderation prefix (2026-04 -> 2026-05).
      // Cleaned in DB on 2026-05-17; these 308s preserve the SEO of the old URLs.
      {
        source: "/affaires/a-verifier-plainte-pour-manquements-lors-d-une-garde-a-vue",
        destination: "/affaires/plainte-pour-manquements-lors-d-une-garde-a-vue",
        statusCode: 308,
      },
      {
        source:
          "/affaires/a-verifier-tentatives-d-ingerence-presumees-de-lagardere-news-dans-une-commission-parlementaire",
        destination:
          "/affaires/tentatives-d-ingerence-presumees-de-lagardere-news-dans-une-commission-parlementaire",
        statusCode: 308,
      },
      {
        source:
          "/affaires/a-verifier-plainte-pour-prise-illegale-d-interets-dans-le-cadre-de-la-commission-sur-l-audiovisuel-public",
        destination:
          "/affaires/plainte-pour-prise-illegale-d-interets-dans-le-cadre-de-la-commission-sur-l-audiovisuel-public",
        statusCode: 308,
      },
    ];
  },
};

const sentryEnabled = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN);
// Attempt source map upload / release creation only when fully configured
// (token + org + project). A partial or invalid config must never pollute the
// build log nor risk failing the build; runtime DSN reporting is independent.
const sentryUploadEnabled = Boolean(
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT
);
// Visible-but-short heads-up when Sentry is on (DSN set) but the upload creds
// are incomplete: not silent, not spammy, never blocking. (Only fires when a DSN
// is present, so local dev without a DSN stays quiet.)
if (sentryEnabled && !sentryUploadEnabled) {
  // eslint-disable-next-line no-console -- intentional build-time diagnostic
  console.warn(
    "[sentry] source map upload disabled: set SENTRY_AUTH_TOKEN + SENTRY_ORG + SENTRY_PROJECT."
  );
}

const finalConfig: NextConfig = sentryEnabled
  ? withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      silent: !process.env.CI,
      // Upload source maps only when token + org + project are all set
      sourcemaps: { disable: !sentryUploadEnabled },
      widenClientFileUpload: true,
      // Route Sentry events through our domain to bypass ad blockers
      tunnelRoute: "/monitoring",
      disableLogger: true,
      // Instruments Vercel Cron jobs defined in vercel.json automatically
      automaticVercelMonitors: true,
      // A bad/partial upload config must not break or spam the build log
      errorHandler: (err) => {
        // eslint-disable-next-line no-console -- intentional build-time diagnostic
        console.warn("[sentry] source map upload failed (non-blocking):", err.message);
      },
    })
  : nextConfig;

// withSentryConfig sets `experimental.clientTraceMetadata` to ["baggage", "sentry-trace"]. Next then
// writes a <meta name="sentry-trace"> and a <meta name="baggage"> carrying a fresh trace id into the
// HTML of every runtime render, ISR regenerations included (measured on /carte, 28/11/2026). Each
// regeneration therefore differs from the cached copy even when the data has not changed, and
// Vercel bills a full ISR write instead of none. Those tags only link a browser pageload trace to
// the server trace, and tracing is off on both sides (see instrumentation*.ts), so they carry
// nothing. Errors are still reported: they do not depend on trace propagation.
if (finalConfig.experimental) {
  delete finalConfig.experimental.clientTraceMetadata;
}

export default finalConfig;
