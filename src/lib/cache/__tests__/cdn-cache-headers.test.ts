import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { COMMUNE_CDN_CACHE_HEADERS, COMMUNE_PAGE_SOURCE } from "../cdn-cache-headers";

// Same matcher as Next's custom routes, so the test reflects production matching.
const require = createRequire(import.meta.url);
const { pathToRegexp } = require("next/dist/compiled/path-to-regexp") as {
  pathToRegexp: (path: string, keys?: unknown[], opts?: Record<string, unknown>) => RegExp;
};
const source = pathToRegexp(COMMUNE_PAGE_SOURCE, [], {
  delimiter: "/",
  sensitive: false,
  strict: false,
});

describe("cache CDN des pages communes", () => {
  it("pose uniquement l'en-tête lu par le CDN de Vercel", () => {
    for (const rule of COMMUNE_CDN_CACHE_HEADERS) {
      expect(rule.headers.map((h) => h.key)).toEqual(["Vercel-CDN-Cache-Control"]);
    }
  });

  it.each(["/territoires/communes/brest-29019", "/territoires/communes/29019"])(
    "couvre la page commune %s",
    (path) => {
      expect(source.test(path)).toBe(true);
    }
  );

  // The sub-pages stay ISR pages: this change is measured on the main page first.
  it.each([
    "/territoires/communes",
    "/territoires/communes/brest-29019/elections",
    "/territoires/communes/brest-29019/budget",
    "/territoires/communes/brest-29019/decisions",
    "/territoires/communes/brest-29019/opengraph-image",
    "/elections/municipales-2026/communes/29019",
  ])("laisse %s en dehors", (path) => {
    expect(source.test(path)).toBe(false);
  });
});
