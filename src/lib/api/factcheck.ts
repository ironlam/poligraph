/**
 * Google Fact Check Tools API client
 *
 * Uses the ClaimReview standard to search for fact-checks from recognized sources.
 * API docs: https://developers.google.com/fact-check/tools/api/reference/rest
 */

import { env } from "@/config/env/server";
import { FACTCHECK_RATE_LIMIT_MS } from "@/config/rate-limits";
import { HTTPClient } from "@/lib/api/http-client";
import { decodeHtmlEntities } from "@/lib/parsing/html-utils";

const client = new HTTPClient({ rateLimitMs: FACTCHECK_RATE_LIMIT_MS });
const scraperClient = new HTTPClient({
  rateLimitMs: 1000,
  timeout: 10_000,
});

const API_BASE = "https://factchecktools.googleapis.com/v1alpha1/claims:search";

export interface FactCheckClaim {
  text: string;
  claimant?: string;
  claimDate?: string;
  claimReview: FactCheckClaimReview[];
}

export interface FactCheckClaimReview {
  publisher: {
    name: string;
    site?: string;
  };
  url: string;
  title: string;
  reviewDate?: string;
  textualRating: string;
  languageCode?: string;
}

export interface FactCheckSearchResponse {
  claims?: FactCheckClaim[];
  nextPageToken?: string;
}

export interface SearchClaimsOptions {
  languageCode?: string;
  pageSize?: number;
  maxPages?: number;
  /** Only reviews published in the last N days. Unset: the whole stock, ranked by relevance. */
  maxAgeDays?: number;
}

/**
 * Search for fact-checked claims via Google Fact Check Tools API
 */
/**
 * Publishers hand us HTML-escaped text ("VÉRIF&#x27;", "Fran&ccedil;ais"). Decode it once here,
 * where it enters, so the stored title, the slug and the page <title> are all readable. URLs are
 * left alone: decoding "&amp;" in one would change the page it points to.
 */
function decodeClaim(claim: FactCheckClaim): FactCheckClaim {
  return {
    ...claim,
    text: decodeHtmlEntities(claim.text),
    ...(claim.claimant !== undefined && { claimant: decodeHtmlEntities(claim.claimant) }),
    claimReview: (claim.claimReview ?? []).map((review) => ({
      ...review,
      title: decodeHtmlEntities(review.title),
      textualRating: decodeHtmlEntities(review.textualRating),
      publisher: { ...review.publisher, name: decodeHtmlEntities(review.publisher.name) },
    })),
  };
}

export async function searchClaims(
  query: string,
  options: SearchClaimsOptions = {}
): Promise<FactCheckClaim[]> {
  const apiKey = env.GOOGLE_FACTCHECK_API_KEY;
  if (!apiKey) {
    throw new Error("GOOGLE_FACTCHECK_API_KEY is not set");
  }

  const { languageCode = "fr", pageSize = 100, maxPages = 3, maxAgeDays } = options;
  const allClaims: FactCheckClaim[] = [];
  let pageToken: string | undefined;
  let pageCount = 0;

  while (pageCount < maxPages) {
    const params = new URLSearchParams({
      query,
      languageCode,
      pageSize: String(pageSize),
      key: apiKey,
    });
    if (maxAgeDays !== undefined) {
      params.set("maxAgeDays", String(maxAgeDays));
    }
    if (pageToken) {
      params.set("pageToken", pageToken);
    }

    const url = `${API_BASE}?${params.toString()}`;
    const { data } = await client.get<FactCheckSearchResponse>(url);

    if (data.claims) {
      allClaims.push(...data.claims.map(decodeClaim));
    }

    pageToken = data.nextPageToken;
    pageCount++;

    if (!pageToken) break;
  }

  return allClaims;
}

/**
 * Fetch the full page title from a fact-check article URL.
 * Falls back to the original title if the page can't be fetched.
 */
export async function fetchPageTitle(url: string, fallbackTitle: string): Promise<string> {
  try {
    const { data: html } = await scraperClient.getText(url, {
      headers: { Accept: "text/html" },
    });

    // Extract og:title and <title> with regex (avoids JSDOM dependency)
    const ogMatch =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);

    const ogTitle = ogMatch?.[1];
    const htmlTitle = titleMatch?.[1];

    const rawTitle = ogTitle || htmlTitle;
    // Compare and return the decoded form: the escaped one looks longer than it reads.
    const fullTitle = rawTitle ? decodeHtmlEntities(rawTitle) : undefined;

    if (fullTitle && fullTitle.trim().length > fallbackTitle.replace(/\.{3}$/, "").trim().length) {
      return fullTitle.trim();
    }

    return fallbackTitle;
  } catch {
    return fallbackTitle;
  }
}

// The verdict normalization is pure and also used by the admin form: it lives apart from this
// HTTP client so that a client component can import it.
export { mapTextualRating } from "@/lib/factchecks/verdict-rating";
