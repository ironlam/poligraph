import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { HTML_LIMITED_BOTS } from "../../../../next.config";
import {
  BLOCKING_METADATA_UA_MARKER,
  COMMUNE_CDN_CACHE_HEADERS,
  COMMUNE_PAGE_SOURCE,
  isCdnCachedPage,
  withBlockingMetadataMarker,
} from "../cdn-cache-headers";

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

describe("une seule copie pour tous les visiteurs", () => {
  it("reconnaît la page commune et elle seule", () => {
    expect(isCdnCachedPage("/territoires/communes/brest-29019")).toBe(true);
    expect(isCdnCachedPage("/territoires/communes/brest-29019/")).toBe(true);
    expect(isCdnCachedPage("/territoires/communes/brest-29019/elections")).toBe(false);
    expect(isCdnCachedPage("/territoires/communes")).toBe(false);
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
