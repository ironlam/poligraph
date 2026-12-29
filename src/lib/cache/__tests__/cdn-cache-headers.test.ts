import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { HTML_LIMITED_BOTS } from "../../../../next.config";
import {
  BLOCKING_METADATA_UA_MARKER,
  CDN_CACHED_PAGE_SOURCES,
  CDN_PAGE_CACHE_HEADERS,
  SCRUTIN_PAGE_CDN_TAG,
  isCdnCachedPage,
  withBlockingMetadataMarker,
} from "../cdn-cache-headers";

// Same matcher as Next's custom routes, so the test reflects production matching.
const require = createRequire(import.meta.url);
const { pathToRegexp } = require("next/dist/compiled/path-to-regexp") as {
  pathToRegexp: (path: string, keys?: unknown[], opts?: Record<string, unknown>) => RegExp;
};
const sources = CDN_CACHED_PAGE_SOURCES.map((source) =>
  pathToRegexp(source, [], { delimiter: "/", sensitive: false, strict: false })
);
const headerMatches = (path: string) => sources.some((source) => source.test(path));

const CACHED = [
  "/territoires/communes/brest-29019",
  "/territoires/communes/29019",
  "/territoires/communes/brest-29019/elections",
  "/territoires/communes/brest-29019/budget",
  "/territoires/communes/brest-29019/decisions",
  "/elections/municipales-2014/communes/29019",
  "/elections/municipales-2020/communes/29019",
  "/elections/municipales-2026/communes/29019",
  "/territoires/cantons/brest-1-2901",
  "/territoires/intercommunalites/brest-metropole-242900314",
  "/territoires/intercommunalites/brest-metropole-242900314/budget",
  "/parlement/votes/scrutin-public-sur-l-ensemble-du-projet-de-loi",
  "/parlement/votes/2026-03-04",
];

// Listings, hubs, share images and every page whose freshness relies on revalidateTag stay out.
const NOT_CACHED = [
  "/territoires/communes",
  "/territoires/communes/brest-29019/opengraph-image",
  "/territoires/departements/finistere",
  "/territoires/departements/finistere/communes/b/1",
  "/territoires/intercommunalites/brest-metropole-242900314/opengraph-image",
  "/elections/municipales-2026",
  "/elections/municipales-2026/departements/29",
  "/elections/presidentielle-2027",
  "/politiques/emmanuel-macron",
  "/affaires/une-affaire",
  "/parlement/votes",
  "/parlement/votes/une-loi/opengraph-image",
  "/politiques/emmanuel-macron/votes",
];

describe("cache CDN de la longue traîne", () => {
  it("pose uniquement les en-têtes lus par le CDN de Vercel", () => {
    for (const rule of CDN_PAGE_CACHE_HEADERS) {
      expect(rule.headers[0]?.key).toBe("Vercel-CDN-Cache-Control");
      for (const { key } of rule.headers.slice(1)) expect(key).toBe("Vercel-Cache-Tag");
    }
  });

  it("étiquette les pages de scrutin et de commune, et elles seules, pour les purger", () => {
    const tagged = CDN_PAGE_CACHE_HEADERS.filter((rule) =>
      rule.headers.some((h) => h.key === "Vercel-Cache-Tag")
    );
    expect(tagged.map((rule) => rule.source)).toEqual([
      "/territoires/communes/:code",
      "/territoires/communes/:code/:suite(budget|elections|decisions)",
      "/elections/:scrutin(municipales-2014|municipales-2020|municipales-2026)/communes/:code",
      "/parlement/votes/:slug",
    ]);
    expect(tagged.at(-1)?.headers.find((h) => h.key === "Vercel-Cache-Tag")?.value).toBe(
      SCRUTIN_PAGE_CDN_TAG
    );
  });

  it.each(CACHED)("couvre %s, en-tête et proxy d'accord", (path) => {
    expect(headerMatches(path)).toBe(true);
    expect(isCdnCachedPage(path)).toBe(true);
  });

  it.each(NOT_CACHED)("laisse %s en dehors, en-tête et proxy d'accord", (path) => {
    expect(headerMatches(path)).toBe(false);
    expect(isCdnCachedPage(path)).toBe(false);
  });
});

describe("une seule copie pour tous les visiteurs", () => {
  it("accepte la barre oblique finale", () => {
    expect(isCdnCachedPage("/territoires/communes/brest-29019/")).toBe(true);
  });

  it("marque le user agent, même absent", () => {
    expect(withBlockingMetadataMarker("Mozilla/5.0 Chrome/131")).toBe(
      `Mozilla/5.0 Chrome/131 ${BLOCKING_METADATA_UA_MARKER}`
    );
    expect(withBlockingMetadataMarker(null)).toBe(BLOCKING_METADATA_UA_MARKER);
  });

  // A browser and a crawler must get the same HTML, metadata in <head>.
  it("donne au navigateur marqué les métadonnées dans <head>, comme aux robots", () => {
    expect(HTML_LIMITED_BOTS.test(withBlockingMetadataMarker("Mozilla/5.0 Chrome/131"))).toBe(true);
    expect(HTML_LIMITED_BOTS.test(withBlockingMetadataMarker(null))).toBe(true);
  });
});

// The scrutin page is purged by its CDN tag, after its readers are expired (src/lib/cache.ts).
// A reader without SCRUTIN_PAGE_DATA_TAG would put a stale entry back in the CDN copy for a day.
describe("lecteurs de la page de scrutin", () => {
  const READERS: Array<[string, string]> = [
    ["src/lib/data/groupes.ts", "getScrutinGroupPositions"],
    ["src/lib/data/groupes.ts", "getScrutinAnalysis"],
    ["src/lib/data/scrutin-official-groups.ts", "getScrutinOfficialGroups"],
    ["src/lib/data/scrutin-departements.ts", "getScrutinVotesParDepartement"],
    ["src/lib/data/historical-group-positions.ts", "getHistoricalGroupPositions"],
    ["src/lib/data/scrutin-context.ts", "getScrutinDossierProgress"],
    ["src/lib/data/scrutin-context.ts", "getSeanceScrutins"],
    ["src/lib/data/scrutin-context.ts", "getScrutinPrincipalAmendment"],
    ["src/lib/data/scrutin-context.ts", "getArticleAmendmentStats"],
    ["src/lib/data/scrutins.ts", "getScrutinsByDate"],
    ["src/lib/data/scrutins.ts", "getAdjacentVoteDates"],
  ];

  it.each(READERS)("%s : %s porte SCRUTIN_PAGE_DATA_TAG", (file, fn) => {
    const src = readFileSync(file, "utf8");
    const start = src.indexOf(`export async function ${fn}(`);
    expect(start).toBeGreaterThanOrEqual(0);
    const next = src.indexOf("\nexport ", start + 1);
    const body = src.slice(start, next === -1 ? undefined : next);
    expect(body).toMatch(/cacheTag\([^;]*SCRUTIN_PAGE_DATA_TAG/);
  });
});

describe("tag CDN des pages de commune", () => {
  // Same interpolation as Next's custom headers: the matched segment fills `:code`.
  const { compileNonPath } = require("next/dist/shared/lib/router/utils/prepare-destination") as {
    compileNonPath: (value: string, params: Record<string, string>) => string;
  };
  const tagOf = (path: string) => {
    for (const rule of CDN_PAGE_CACHE_HEADERS) {
      const keys: Array<{ name: string }> = [];
      const match = pathToRegexp(rule.source, keys, {
        delimiter: "/",
        sensitive: false,
        strict: false,
      }).exec(path);
      if (!match) continue;
      const params = Object.fromEntries(keys.map((key, i) => [key.name, match[i + 1] ?? ""]));
      const tag = rule.headers.find((h) => h.key === "Vercel-Cache-Tag")?.value;
      return tag ? compileNonPath(tag, params) : null;
    }
    return null;
  };

  it("donne à la page et à ses sous-pages le tag que purgeCommunePages supprime", () => {
    expect(tagOf("/territoires/communes/collonges-au-mont-d-or-69063")).toBe(
      "commune-page-collonges-au-mont-d-or-69063"
    );
    expect(tagOf("/territoires/communes/collonges-au-mont-d-or-69063/elections")).toBe(
      "commune-page-collonges-au-mont-d-or-69063"
    );
    expect(tagOf("/elections/municipales-2026/communes/69063")).toBe("municipales-commune-69063");
  });
});
