import { env } from "@/config/env/server";
import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse, type NextFetchEvent } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import * as Sentry from "@sentry/nextjs";
import {
  resolveRateLimitMode,
  degradedActionForTier,
  isProductionRuntime,
  shouldEmitDegradedAlert,
  type RateLimitMode,
} from "@/lib/ratelimit/degraded-mode";
import { getUpstashCredentials } from "@/lib/ratelimit/upstash-credentials";
import { recordApiCall } from "@/lib/api/usage-stats";
import { buildVotesListingRedirect } from "@/lib/parlement-votes-redirect";
import { buildFactchecksPoliticianRedirect } from "@/lib/factchecks-politician-redirect";
import { ADMIN_COOKIE_NAME, verifySessionToken } from "@/lib/auth-token";
import { adminLoginNext } from "@/lib/admin-redirect";
import { getLegacyMeasureId } from "@/lib/presidentielle/measure-route";
import { departementCommunesRewritePath } from "@/lib/territoires/departement-communes";
import { legacyCommunePath, TERRITOIRES_SEARCH_PATH } from "@/lib/territoires/paths";
import { presidentialAffairsRewritePath } from "@/lib/presidentielle/affaires-listing";
import { presidentialComparisonRewritePath } from "@/lib/presidentielle/comparison-rewrite";
import { isOpenDataFile } from "@/lib/api/open-data-files";

// ─── Rate limit tiers ────────────────────────────────────────────

type RateLimitTier =
  | "general"
  | "search"
  | "autocomplete"
  | "reconcile"
  | "export"
  | "opendata"
  | "admin"
  | "subscribe"
  | "feedback";

const PRESIDENTIAL_SEARCH_PAGE_PATH = "/elections/presidentielle-2027/recherche";
/** HTML search pages: rate-limited like the search API, answered with an HTML state when limited. */
const SEARCH_PAGE_PATHS = new Set([PRESIDENTIAL_SEARCH_PAGE_PATH, TERRITOIRES_SEARCH_PATH]);

const TIER_CONFIG: Record<RateLimitTier, { tokens: number; window: string }> = {
  general: { tokens: 60, window: "1m" },
  search: { tokens: 30, window: "1m" },
  autocomplete: { tokens: 60, window: "1m" },
  // One token buys a batch of up to fifty name searches, whatever its size: the quota is sized
  // for full batches and kept apart from the interactive search.
  reconcile: { tokens: 10, window: "1m" },
  export: { tokens: 5, window: "1m" },
  // Files of the datasets published on data.gouv.fr, in their exact published form: one CDN entry
  // each, so the database is not the limit here. Same ceiling as the firewall rule on /api/export.
  // See src/lib/api/open-data-files.ts.
  opendata: { tokens: 20, window: "1m" },
  admin: { tokens: 30, window: "1m" },
  subscribe: { tokens: 8, window: "1m" },
  // Un retour par visiteur suffit : six par heure absorbent un foyer ou un réseau partagé.
  feedback: { tokens: 6, window: "1h" },
};

// ─── Lazy-init rate limiters ─────────────────────────────────────

let redis: Redis | null = null;
const limiters = new Map<RateLimitTier, Ratelimit>();

function getRedis(): Redis | null {
  if (redis) return redis;

  // Integration vars (POLIGRAPH_API_KV_*) first, then manual UPSTASH_* aliases.
  const creds = getUpstashCredentials();
  if (!creds) return null;

  redis = new Redis({ url: creds.url, token: creds.token });
  return redis;
}

function getLimiter(tier: RateLimitTier): Ratelimit | null {
  if (limiters.has(tier)) return limiters.get(tier)!;

  const client = getRedis();
  if (!client) return null;

  const config = TIER_CONFIG[tier];
  const limiter = new Ratelimit({
    redis: client,
    limiter: Ratelimit.slidingWindow(config.tokens, config.window as `${number}${"s" | "m" | "h"}`),
    prefix: `rl:${tier}`,
  });

  limiters.set(tier, limiter);
  return limiter;
}

// ─── Degraded-mode alerting (Lot 3A) ─────────────────────────────

const DEGRADED_ALERT_THROTTLE_MS = 5 * 60 * 1000; // 5 min
let lastDegradedAlertAt: number | null = null;
let lastUnconfiguredWarnAt: number | null = null;

/**
 * Surface that rate limiting is degraded by a RUNTIME outage (Upstash configured
 * but unreachable). Throttled so it fires at most once per window per instance.
 * In production: console error (Vercel logs) + Sentry warning, flushed via
 * `event.waitUntil`. Outside production: a single light log.
 */
function reportDegradedMode(
  mode: RateLimitMode,
  tier: RateLimitTier,
  pathname: string,
  event: NextFetchEvent
): void {
  if (mode === "enforced") return;
  const now = Date.now();
  if (!shouldEmitDegradedAlert(lastDegradedAlertAt, now, DEGRADED_ALERT_THROTTLE_MS)) {
    return;
  }
  lastDegradedAlertAt = now;

  const detail = `Upstash injoignable, limitation de débit dégradée (tier=${tier}, route=${pathname})`;
  if (mode === "degraded-prod") {
    // eslint-disable-next-line no-console -- deliberate ops signal (Vercel logs)
    console.error(`[ratelimit] PRODUCTION ${detail}`);
    Sentry.captureMessage(`Rate limiting dégradé : ${detail}`, "warning");
    event.waitUntil(Sentry.flush(2000));
  } else {
    // eslint-disable-next-line no-console -- deliberate ops signal (dev)
    console.warn(`[ratelimit] ${detail} (hors production, fallback autorisé)`);
  }
}

/**
 * Surface that Upstash is NOT configured at all (no credentials) — distinct from
 * a runtime outage. Rate limiting runs OFF in this case (open passthrough, never
 * fail-closed), so this throttled warn is the only signal. Static message (no
 * request data) to avoid any log injection.
 */
function reportUnconfigured(): void {
  const now = Date.now();
  if (!shouldEmitDegradedAlert(lastUnconfiguredWarnAt, now, DEGRADED_ALERT_THROTTLE_MS)) return;
  lastUnconfiguredWarnAt = now;
  // eslint-disable-next-line no-console -- deliberate ops signal
  console.warn("[ratelimit] Upstash non configuré — limitation de débit désactivée");
}

/**
 * Build the response for a RUNTIME outage (Upstash configured but unreachable):
 * throttled alert, then fail the export tier closed (503) in production while
 * letting everything else through. Only reached when a limiter exists but throws.
 */
function degradedResponse(
  tier: RateLimitTier,
  pathname: string,
  request: NextRequest,
  event: NextFetchEvent
): NextResponse {
  const mode = resolveRateLimitMode(
    false,
    isProductionRuntime({ VERCEL_ENV: process.env.VERCEL_ENV, NODE_ENV: process.env.NODE_ENV })
  );
  reportDegradedMode(mode, tier, pathname, event);

  if (degradedActionForTier(mode, tier) === "block") {
    const blocked = NextResponse.json(
      { error: "Limitation de débit indisponible. Réessayez plus tard." },
      {
        status: 503,
        headers: {
          "Retry-After": "60",
          ...(isV1Route(pathname) ? CORS_HEADERS : {}),
        },
      }
    );
    applySubscribeCors(request, blocked);
    return blocked;
  }

  return openPassthrough(request, pathname);
}

// ─── Route → tier mapping ────────────────────────────────────────

export function getRateLimitTier(pathname: string, search = ""): RateLimitTier | null {
  // Excluded routes — handled by their own rate limiting or internal
  if (pathname.startsWith("/api/chat")) return null;
  if (pathname.startsWith("/api/cron")) return null;
  // Mailjet webhook is signed with HMAC; rate limit per-IP would punish bursty
  // legitimate batches from a small set of Mailjet IPs.
  if (pathname.startsWith("/api/newsletter/webhook")) return null;

  // Admin routes — separate tier (auth endpoint has its own stricter limiter too)
  if (pathname.startsWith("/api/admin")) return "admin";

  if (
    pathname.startsWith("/api/newsletter/subscribe") ||
    pathname.startsWith("/api/newsletter/forget")
  ) {
    return "subscribe";
  }
  if (pathname.startsWith("/api/feedback")) return "feedback";
  if (isOpenDataFile(pathname, search)) return "opendata";
  if (pathname.startsWith("/api/export")) return "export";
  if (SEARCH_PAGE_PATHS.has(pathname)) return "search";
  if (pathname.startsWith("/api/elections/presidentielle-2027/recherche")) {
    return "autocomplete";
  }
  // Suggestions of the Territoires field: own quota, so typing cannot exhaust the one of
  // /territoires/recherche, the free-text fallback.
  if (pathname === "/api/search/territoires") return "autocomplete";
  // Votes suggestions: title match through its trigram index, ranked among 200 candidates
  // (under 200 ms on 2026-12-08). The listing's free-text search keeps the search quota.
  if (pathname === "/api/search/votes") return "autocomplete";
  // Search log beacons follow a search already counted: they must not spend the search quota.
  if (pathname.startsWith("/api/search/log")) return "general";
  // The palette's local index: one shared CDN entry loaded once per tab, not a search.
  if (pathname === "/api/search/popular") return "general";
  if (pathname.startsWith("/api/search")) return "search";
  if (pathname === "/api/reconcile") return "reconcile";
  if (pathname.startsWith("/api/")) return "general";

  return null;
}

// ─── Client IP extraction ────────────────────────────────────────

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]!.trim() ||
    request.headers.get("x-real-ip") ||
    "127.0.0.1"
  );
}

// ─── CORS for public v1 API ──────────────────────────────────────

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function isV1Route(pathname: string): boolean {
  return pathname.startsWith("/api/v1/");
}

// ─── CORS for newsletter subscribe (boussole) ────────────────────

const SUBSCRIBE_CORS_ORIGINS = ["https://boussole.poligraph.fr", "http://localhost:8081"];

function applySubscribeCors(request: NextRequest, response: NextResponse): void {
  if (request.nextUrl.pathname !== "/api/newsletter/subscribe") return;
  const origin = request.headers.get("origin");
  if (!origin || !SUBSCRIBE_CORS_ORIGINS.includes(origin)) return;
  response.headers.set("Access-Control-Allow-Origin", origin);
  response.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type");
  response.headers.set("Vary", "Origin");
}

/** Pass the request through while preserving the API CORS headers. */
function openPassthrough(request: NextRequest, pathname: string): NextResponse {
  const response = NextResponse.next();
  if (isV1Route(pathname)) {
    Object.entries(CORS_HEADERS).forEach(([k, v]) => response.headers.set(k, v));
  }
  applySubscribeCors(request, response);
  return response;
}

// ─── API rate limiting ───────────────────────────────────────────

/**
 * Per-IP rate limiting for /api routes (Upstash sliding window). Returns the
 * response to send (CORS preflight 204 / 429 / 503-on-outage / passthrough with
 * headers), or null when the path is not subject to limiting so the proxy
 * continues.
 *
 * Two non-enforced cases are kept deliberately distinct:
 * - Upstash NOT configured (no credentials): rate limiting is OFF — open
 *   passthrough for every tier, never 503 (so /api/export keeps working).
 * - Runtime outage (limiter exists but throws): prudent degraded policy, which
 *   fails the export tier closed (503) in production only.
 */
async function applyApiRateLimit(
  request: NextRequest,
  event: NextFetchEvent
): Promise<NextResponse | null> {
  const pathname = request.nextUrl.pathname;

  // CORS preflight for v1 API
  if (isV1Route(pathname) && request.method === "OPTIONS") {
    return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
  }

  const tier = getRateLimitTier(pathname, request.nextUrl.search);
  if (!tier) return null;

  const limiter = getLimiter(tier);
  if (!limiter) {
    // Upstash not configured at all → rate limiting OFF (open, never fail-closed).
    reportUnconfigured();
    return openPassthrough(request, pathname);
  }

  const ip = getClientIp(request);
  let success: boolean;
  let limit: number;
  let remaining: number;
  let reset: number;
  try {
    ({ success, limit, remaining, reset } = await limiter.limit(ip));
  } catch {
    // Upstash configured but unreachable at runtime: prudent degraded policy.
    return degradedResponse(tier, pathname, request, event);
  }

  if (!success) {
    return buildRateLimitExceededResponse(request, limit, reset);
  }

  // Post-response counter: same mechanism as the degraded-mode Sentry flush above,
  // so it adds no latency. `recordApiCall` swallows its own errors.
  const client = getRedis();
  if (client) {
    event.waitUntil(
      recordApiCall(
        client,
        pathname,
        request.headers.get("user-agent"),
        request.nextUrl.searchParams
      )
    );
  }

  const response = NextResponse.next();
  response.headers.set("X-RateLimit-Limit", String(limit));
  response.headers.set("X-RateLimit-Remaining", String(remaining));
  response.headers.set("X-RateLimit-Reset", String(reset));
  if (isV1Route(pathname)) {
    Object.entries(CORS_HEADERS).forEach(([k, v]) => response.headers.set(k, v));
  }
  applySubscribeCors(request, response);
  return response;
}

export function buildRateLimitExceededResponse(
  request: NextRequest,
  limit: number,
  reset: number
): NextResponse {
  const pathname = request.nextUrl.pathname;
  const headers: Record<string, string> = {
    "Retry-After": String(Math.max(0, Math.ceil((reset - Date.now()) / 1000))),
    "X-RateLimit-Limit": String(limit),
    "X-RateLimit-Remaining": "0",
    "X-RateLimit-Reset": String(reset),
    ...(isV1Route(pathname) ? CORS_HEADERS : {}),
  };

  if (SEARCH_PAGE_PATHS.has(pathname)) {
    const target = request.nextUrl.clone();
    target.searchParams.set("limite", "1");
    return NextResponse.rewrite(target, { status: 429, headers });
  }

  const limited = NextResponse.json(
    { error: "Trop de requêtes. Réessayez plus tard." },
    { status: 429, headers }
  );
  applySubscribeCors(request, limited);
  return limited;
}

/**
 * Whether the request carries a session token WE issued, and that has not expired.
 *
 * `verifySessionToken` lives in `@/lib/auth-token`, which imports no `next/headers`: the proxy and
 * `isAuthenticated()` then share one implementation of the HMAC check instead of two that drift.
 */
export function hasValidAdminSession(request: NextRequest): boolean {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  return token !== undefined && verifySessionToken(token);
}

/** Decodes a base64 value; an unreadable one gives an empty string instead of an exception. */
function decodeBase64(value: string): string {
  try {
    return atob(value);
  } catch {
    return "";
  }
}

// ─── Proxy (Next 16 convention; the active middleware-like layer) ──

/**
 * A percent-encoded backslash in the path makes the Next standalone launcher
 * build a require() from the raw pathname and die with MODULE_NOT_FOUND, so the
 * request answers 500 instead of 404 (15 such paths in the production log of
 * 2026-09-01, all from one scanner). Only the encoded form can get here: the
 * WHATWG URL parser normalises a raw backslash to a slash before routing.
 */
export function hasEncodedBackslash(pathname: string): boolean {
  return /%5c/i.test(pathname);
}

function isStagingPassword(password: string | undefined): boolean {
  const expected = env.ADMIN_PASSWORD;
  if (!password || !expected) return false;
  // Same comparison as the session signature in auth-token.ts: no digest of the password, and
  // timingSafeEqual only runs on buffers of equal length (it throws otherwise).
  const actualBytes = Buffer.from(password);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const pathname = request.nextUrl.pathname;

  // Bare 404 rather than a rewrite to the 404 page: no route matches a path the
  // router cannot even resolve, and this costs no page render.
  if (hasEncodedBackslash(pathname)) {
    return new NextResponse(null, { status: 404 });
  }

  // Canonicalize the legacy /parlement?<filters> listing to /parlement/votes (HTTP 308).
  if (pathname === "/parlement") {
    const target = buildVotesListingRedirect(request.nextUrl.searchParams);
    if (target) {
      return NextResponse.redirect(new URL(target, request.url), 308);
    }
  }

  // The per-politician view of the fact-check listing moved to its own page (HTTP 301).
  if (pathname === "/factchecks") {
    const target = buildFactchecksPoliticianRedirect(request.nextUrl.searchParams);
    if (target) {
      return NextResponse.redirect(new URL(target, request.url), 301);
    }
  }

  const vercelEnv = process.env.VERCEL_ENV;

  // Protect non-production environments (preview, staging) with Basic Auth
  if (vercelEnv && vercelEnv !== "production") {
    // Allow API routes (for MCP, webhooks, etc.)
    if (!pathname.startsWith("/api/")) {
      const auth = request.headers.get("authorization");
      // Denied by default: only a Basic header carrying the right password opens the preview.
      let authorized = false;

      // No configured password, no access: an unset variable must never match an absent password.
      if (auth && env.ADMIN_PASSWORD) {
        const [scheme, encoded] = auth.split(" ");
        // HTTP authentication schemes are case-insensitive (RFC 9110, section 11.1).
        if (scheme?.toLowerCase() === "basic" && encoded) {
          const decoded = decodeBase64(encoded);
          const [, password] = decoded.split(":");
          if (!isStagingPassword(password)) {
            return new NextResponse("Accès restreint — staging", {
              status: 401,
              headers: { "WWW-Authenticate": 'Basic realm="Staging"' },
            });
          }
          authorized = true;
        }
      }

      if (!authorized) {
        return new NextResponse("Accès restreint — staging", {
          status: 401,
          headers: { "WWW-Authenticate": 'Basic realm="Staging"' },
        });
      }
    }
  }

  // Resolve legacy CUID measure URLs in a Node route handler after preview authentication. The
  // rewrite stays internal; that handler performs the lookup and returns a visible HTTP 308.
  const legacyMeasureId = getLegacyMeasureId(pathname);
  if (legacyMeasureId !== null) {
    const target = request.nextUrl.clone();
    target.pathname = `/elections/presidentielle-2027/mesures/par-id/${legacyMeasureId}`;
    return NextResponse.rewrite(target);
  }

  // A filtered commune list of a department page (?lettre=, ?page=) is served by its own cached
  // segment, so the page route never reads searchParams. See departement-communes.ts.
  const communesPath = departementCommunesRewritePath(pathname, request.nextUrl.searchParams);
  if (communesPath !== null) {
    const target = request.nextUrl.clone();
    target.pathname = communesPath;
    target.search = "";
    return NextResponse.rewrite(target);
  }

  // A filtered, sorted or paginated view of the presidential affairs listing is served by its own
  // cached segment, so the listing page never reads searchParams. See affaires-listing.ts.
  const affairsPath = presidentialAffairsRewritePath(pathname, request.nextUrl.searchParams);
  if (affairsPath !== null) {
    const target = request.nextUrl.clone();
    target.pathname = affairsPath;
    target.search = "";
    return NextResponse.rewrite(target);
  }

  // A comparison URL that selects candidates or a subject is served by its own route, so the bare
  // comparison page never reads searchParams and stays cached. See comparison-rewrite.ts. The query
  // is kept: that route reads it.
  const comparisonPath = presidentialComparisonRewritePath(pathname, request.nextUrl.searchParams);
  if (comparisonPath !== null) {
    const target = request.nextUrl.clone();
    target.pathname = comparisonPath;
    return NextResponse.rewrite(target);
  }

  // Protect admin API routes (except auth endpoint).
  //
  // The token is VERIFIED, not merely present (issue #647). Checking `session?.value` let
  // `admin_session=1` through, and every admin page without its own isAuthenticated() call then
  // rendered: four pages out of thirty-seven had one.
  if (pathname.startsWith("/api/admin") && !pathname.startsWith("/api/admin/auth")) {
    if (!hasValidAdminSession(request)) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }
  }

  // Protect admin pages.
  if (pathname.startsWith("/admin") && !pathname.startsWith("/admin/login")) {
    if (!hasValidAdminSession(request)) {
      const login = new URL("/admin/login", request.url);
      // The page asked for survives the login detour, query included: a link from a report lands
      // where it points, and the OAuth consent screen keeps the query that is its whole request.
      const next = adminLoginNext(pathname, request.nextUrl.search);
      if (next) login.searchParams.set("next", next);
      return NextResponse.redirect(login);
    }
  }

  // Commune addresses written with the bare INSEE code: a real 308 to the readable address,
  // answered by a Route Handler (a page cannot). No query here, the handler does the lookup.
  const legacyCommune = legacyCommunePath(pathname);
  if (legacyCommune) {
    const target = new URL("/api/territoires/commune-redirect", request.url);
    target.searchParams.set("code", legacyCommune.code);
    target.searchParams.set("suite", legacyCommune.suite);
    return NextResponse.rewrite(target);
  }

  // Per-IP rate limiting for /api routes.
  const rateLimited = await applyApiRateLimit(request, event);
  if (rateLimited) return rateLimited;

  return NextResponse.next();
}

/**
 * Where the proxy runs, as an allowlist.
 *
 * On Vercel the proxy runs before the CDN cache and is billed like a function (invocation, active
 * CPU, memory) on every request it matches, cache hits included. A page kept in the CDN or ISR
 * cache therefore still costs one invocation per view as long as the matcher covers it. So the
 * matcher lists only what the function above acts on, and a query-dependent rewrite or redirect
 * matches only when its query key is present: the bare page stays outside the proxy.
 *
 * Adding a branch to the proxy means adding its paths here: `src/proxy-matcher.test.ts` checks
 * one URL per branch, and that the cached pages stay outside.
 *
 * Non-production hosts (staging and the *.vercel.app deployment URLs) keep the full matcher:
 * their Basic Auth must cover every page.
 *
 * Kept as literals: Next.js reads `config.matcher` statically at build time and ignores computed
 * values.
 */
export const config = {
  matcher: [
    // Non-production hosts: Basic Auth on every page.
    {
      source: "/((?!_next/static|_next/image|favicon.ico|icon.svg|logo.svg).*)",
      has: [{ type: "host", value: "staging\\.poligraph\\.fr" }],
    },
    {
      source: "/((?!_next/static|_next/image|favicon.ico|icon.svg|logo.svg).*)",
      has: [{ type: "host", value: ".+\\.vercel\\.app" }],
    },
    // Malformed paths a scanner sends (encoded backslash): bare 404 instead of a 500.
    "/:path(.*%5[cC].*)",
    // API: per-IP rate limiting, admin session, CORS of the public API and of the subscription.
    "/api/:path*",
    // Admin pages: session check and login redirect.
    "/admin/:path*",
    // HTML search pages, rate-limited like the search API.
    "/elections/presidentielle-2027/recherche",
    "/territoires/recherche",
    // Legacy addresses answered by a redirect or an internal rewrite.
    "/elections/presidentielle-2027/mesures/:id(c[a-z0-9]{20,31})",
    "/territoires/communes/:code([0-9]{5}|2[AB][0-9]{3})/:suite(elections|decisions)?",
    // Query-dependent redirects and rewrites, only when the query key is there.
    { source: "/parlement", has: [{ type: "query", key: "page" }] },
    { source: "/parlement", has: [{ type: "query", key: "result" }] },
    { source: "/parlement", has: [{ type: "query", key: "legislature" }] },
    { source: "/parlement", has: [{ type: "query", key: "chamber" }] },
    { source: "/parlement", has: [{ type: "query", key: "theme" }] },
    { source: "/parlement", has: [{ type: "query", key: "type" }] },
    { source: "/parlement", has: [{ type: "query", key: "search" }] },
    { source: "/factchecks", has: [{ type: "query", key: "politician" }] },
    { source: "/territoires/departements/:slug", has: [{ type: "query", key: "lettre" }] },
    { source: "/territoires/departements/:slug", has: [{ type: "query", key: "page" }] },
    {
      source: "/elections/presidentielle-2027/affaires-judiciaires",
      has: [{ type: "query", key: "candidat" }],
    },
    {
      source: "/elections/presidentielle-2027/affaires-judiciaires",
      has: [{ type: "query", key: "tri" }],
    },
    {
      source: "/elections/presidentielle-2027/affaires-judiciaires",
      has: [{ type: "query", key: "page" }],
    },
    // The comparison reads `page-<slug>` keys too, which a `has` condition cannot list: the bare
    // page goes through the proxy, which leaves it alone.
    "/elections/presidentielle-2027/comparer",
  ],
};
