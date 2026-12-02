import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchBrave } from "../brave-search";
import { screenWebResult } from "@/lib/affair-discovery/web-lead-filter";

const publishers = [
  ["leparisien.fr", "Le Parisien"],
  ["sudouest.fr", "Sud Ouest"],
  ["ouest-france.fr", "Ouest-France"],
  ["infonormandie.com", "InfoNormandie"],
  ["moselle.tv", "Moselle TV"],
  ["radiomelodie.com", "Radio Mélodie"],
  ["demoisellefm.com", "Demoiselle FM"],
];

const politician = { firstName: "Camille", lastName: "Exemple" };
const fetchMock = vi.fn();

function respondWith(urls: string[]) {
  fetchMock.mockResolvedValue(
    new Response(
      JSON.stringify({
        web: {
          results: urls.map((url) => ({
            url,
            title: "Camille Exemple poursuivi devant le tribunal correctionnel",
            description: "Audience annoncée par la rédaction.",
            page_age: "2026-12-01T10:00:00Z",
          })),
        },
      }),
      { status: 200 }
    )
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubEnv("BRAVE_API_KEY", "cle-de-test");
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("de la réponse Brave au filtre judiciaire", () => {
  it.each(publishers)(
    "transmet les articles de %s avec leur éditeur résolu",
    async (host, name) => {
      const urls = [`https://${host}/article`, `https://www.${host}/article`];
      respondWith(urls);

      const results = await searchBrave("Camille Exemple affaire judiciaire");

      expect(results).toHaveLength(2);
      expect(results.map((result) => result.url)).toEqual(urls);
      for (const result of results) {
        expect(result.publisher).toBe(name);
        expect(result.pageAge).toBe("2026-12-01T10:00:00Z");
        expect(screenWebResult(result, politician).keep).toBe(true);
      }
    }
  );

  it.each(publishers)("écarte les imitateurs de %s avant le filtre judiciaire", async (host) => {
    respondWith([
      `https://${host}.example.net/article`,
      `https://not${host}/article`,
      `https://${host}@example.net/article`,
    ]);

    expect(await searchBrave("Camille Exemple affaire judiciaire")).toEqual([]);
  });

  it.each(publishers)(
    "ne laisse pas les sous-domaines non admis de %s franchir le filtre judiciaire",
    async (host) => {
      respondWith([`https://blogs.${host}/article`, `https://annonceslegales.${host}/article`]);

      const results = await searchBrave("Camille Exemple affaire judiciaire");

      expect(results.filter((result) => screenWebResult(result, politician).keep)).toEqual([]);
    }
  );
});
