import { describe, expect, it } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config } from "@/proxy";
import { CDN_CACHED_PAGE_SOURCES } from "@/lib/cache/cdn-cache-headers";

// The proxy runs before the CDN cache and is billed on every request it matches, cache hits
// included (see the comment on `config` in src/proxy.ts). Each branch of the proxy must stay
// reachable, and the pages served from a cache must stay outside.

const runs = (url: string, host = "poligraph.fr") =>
  unstable_doesMiddlewareMatch({
    config,
    url,
    headers: { host },
  });

describe("proxy : chemins couverts", () => {
  it.each([
    // Rate limiting, admin session and CORS of the API.
    "/api/v1/politiques",
    "/api/admin/politiques/abc/mandats",
    "/api/search/global?q=macron",
    "/api/newsletter/subscribe",
    "/api/export/politiques",
    // Admin pages, the login page included (the proxy leaves it alone).
    "/admin",
    "/admin/politiques",
    "/admin/login",
    // HTML search pages, rate-limited.
    "/elections/presidentielle-2027/recherche?q=retraites",
    "/territoires/recherche?q=brest",
    // Legacy addresses.
    "/elections/presidentielle-2027/mesures/cmabcdefghijklmnopqrstu",
    "/territoires/communes/29019",
    "/territoires/communes/2A004",
    "/territoires/communes/29019/elections",
    "/territoires/communes/29019/decisions",
    // Query-dependent redirects and rewrites.
    "/parlement?page=2",
    "/parlement?theme=sante",
    "/parlement?search=retraites",
    "/factchecks?politician=emmanuel-macron",
    "/territoires/departements/finistere?lettre=B",
    "/territoires/departements/finistere?page=3",
    "/elections/presidentielle-2027/affaires-judiciaires?candidat=jean-dupont",
    "/elections/presidentielle-2027/affaires-judiciaires?tri=recent",
    "/elections/presidentielle-2027/affaires-judiciaires?page=2",
    "/elections/presidentielle-2027/comparer?candidat=a&candidat=b",
    "/elections/presidentielle-2027/comparer?page-a=2",
    // Malformed path sent by scanners.
    "/politiques/%5c..%5cetc",
    "/politiques/%5C..%5Cetc",
  ])("%s", (url) => {
    expect(runs(url)).toBe(true);
  });
});

describe("proxy : pages servies depuis un cache, hors du proxy", () => {
  it.each([
    "/",
    "/politiques/emmanuel-macron",
    "/parlement",
    "/parlement/votes",
    "/factchecks",
    "/territoires/departements/finistere",
    "/elections/presidentielle-2027",
    "/elections/presidentielle-2027/affaires-judiciaires",
    "/elections/presidentielle-2027/mesures/retraite-a-60-ans",
    "/territoires/communes/brest-29019",
    "/territoires/communes/brest-29019/budget",
    "/territoires/cantons/brest-1",
    "/territoires/intercommunalites/brest-metropole",
    "/elections/municipales-2026/communes/29019",
    "/parlement/votes/scrutin-1234",
    "/monitoring",
    "/sitemap.xml",
    "/robots.txt",
    "/_next/static/chunks/main.js",
  ])("%s", (url) => {
    expect(runs(url)).toBe(false);
  });

  it("laisse dehors chaque famille de pages en cache CDN", () => {
    const samples: Record<string, string> = {
      "/territoires/communes/:code": "/territoires/communes/quimper-29232",
      "/territoires/communes/:code/:suite(budget|elections|decisions|conseil)":
        "/territoires/communes/quimper-29232/elections",
      "/elections/:scrutin(municipales-2014|municipales-2020|municipales-2026)/communes/:code":
        "/elections/municipales-2020/communes/29232",
      "/territoires/cantons/:slug": "/territoires/cantons/quimper-1",
      "/territoires/intercommunalites/:slug": "/territoires/intercommunalites/quimper-bretagne",
      "/territoires/intercommunalites/:slug/budget":
        "/territoires/intercommunalites/quimper-bretagne/budget",
      "/parlement/votes/:slug": "/parlement/votes/scrutin-42",
    };
    for (const source of CDN_CACHED_PAGE_SOURCES) {
      const url = samples[source];
      expect(url, `exemple manquant pour ${source}`).toBeDefined();
      expect(runs(url!), source).toBe(false);
    }
  });
});

describe("proxy : environnements hors production", () => {
  it.each(["staging.poligraph.fr", "poligraph-abc123-ld-company.vercel.app"])(
    "couvre toutes les pages sur %s",
    (host) => {
      expect(runs("/", host)).toBe(true);
      expect(runs("/territoires/communes/brest-29019", host)).toBe(true);
      expect(runs("/parlement/votes", host)).toBe(true);
      expect(runs("/_next/static/chunks/main.js", host)).toBe(false);
    }
  );
});
