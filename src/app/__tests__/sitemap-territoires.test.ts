import { beforeEach, describe, expect, it, vi } from "vitest";

// Shard 5 announces the Territoires section: the entry page, the 18 regions, and the communes the
// shared predicate keeps indexable. The SQL itself is guarded at the source level in
// indexation-doctrine.test.ts; this file checks what the shard does with the rows it reads.

const h = vi.hoisted(() => {
  const queryRaw = vi.fn();
  // Published accounts batches read by getEchellesComptesPubliees(); none by default.
  const repereImportFindMany = vi.fn(async () => [] as unknown[]);
  const fallback: ProxyHandler<Record<string, unknown>> = {
    get(_t, model: string) {
      if (model === "$queryRaw") return queryRaw;
      if (model === "repereImport") return { findMany: repereImportFindMany };
      return new Proxy({}, { get: () => async () => [] });
    },
  };
  return { queryRaw, repereImportFindMany, db: new Proxy({}, fallback), cacheTag: vi.fn() };
});

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ cacheTag: h.cacheTag, cacheLife: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: h.db }));

import sitemap from "@/app/sitemap";
import { SITEMAP_SHARD_TAGS } from "@/lib/seo/sitemap-tags";
import { REGIONS } from "@/config/regions";

const shard0 = () => sitemap({ id: Promise.resolve("0") });
const shard5 = () => sitemap({ id: Promise.resolve("5") });
const path = (url: string) => url.replace(/^https?:\/\/[^/]+/, "");

beforeEach(() => {
  vi.clearAllMocks();
  // Communes, then intercommunalities, then cantons: none unless a test says so.
  h.queryRaw.mockResolvedValue([]);
});

describe("sitemap : rubrique Territoires", () => {
  it("annonce l'entrée, la page des données, les 18 régions et les communes retenues", async () => {
    h.queryRaw.mockResolvedValueOnce([
      { id: "75056", name: "Paris", lastmod: new Date("2026-10-01T00:00:00Z") },
      { id: "2A004", name: "Ajaccio", lastmod: new Date("2026-09-01T00:00:00Z") },
    ]);
    const urls = (await shard5()).map((e) => path(e.url));

    expect(urls[0]).toBe("/territoires");
    expect(REGIONS).toHaveLength(18);
    for (const region of REGIONS) expect(urls).toContain(`/territoires/regions/${region.slug}`);
    expect(urls).toContain("/territoires/communes/paris-75056");
    expect(urls).toContain("/territoires/communes/ajaccio-2A004");
    expect(urls).toContain("/territoires/donnees");
    expect(urls).toContain("/territoires/methode/epargne-brute");
    expect(urls).toContain("/territoires/methode/rapports-des-chambres-des-comptes");
    expect(urls).toHaveLength(2 + 9 + 1 + 18 + 2);
  });

  it("date chaque commune du dernier changement du mandat de son maire", async () => {
    h.queryRaw.mockResolvedValueOnce([
      { id: "75056", name: "Paris", lastmod: new Date("2026-10-01T00:00:00Z") },
      { id: "13055", name: "Marseille", lastmod: new Date("2026-08-01T00:00:00Z") },
    ]);
    const entries = await shard5();
    const lastmod = (suffix: string) => entries.find((e) => e.url.endsWith(suffix))?.lastModified;
    expect(lastmod("/territoires/communes/marseille-13055")).toEqual(
      new Date("2026-08-01T00:00:00Z")
    );
    expect(lastmod("/territoires")).toEqual(new Date("2026-10-01T00:00:00Z"));
  });

  it("annonce la page des élections seulement pour une commune avec résultats, datée par eux", async () => {
    h.queryRaw.mockResolvedValueOnce([
      {
        id: "35238",
        name: "Rennes",
        lastmod: new Date("2026-10-01T00:00:00Z"),
        electionsLastmod: new Date("2026-10-12T00:00:00Z"),
      },
      {
        id: "13055",
        name: "Marseille",
        lastmod: new Date("2026-08-01T00:00:00Z"),
        electionsLastmod: null,
      },
    ]);
    const entries = await shard5();
    const find = (suffix: string) => entries.find((e) => e.url.endsWith(suffix));
    expect(find("/territoires/communes/rennes-35238/elections")?.lastModified).toEqual(
      new Date("2026-10-12T00:00:00Z")
    );
    expect(find("/territoires/communes/marseille-13055/elections")).toBeUndefined();
    expect(find("/territoires/communes/marseille-13055")).toBeDefined();
  });

  it("garde l'entrée, la page des données et les régions sans aucune commune indexable", async () => {
    h.queryRaw.mockResolvedValueOnce([]);
    const urls = (await shard5()).map((e) => path(e.url));
    expect(urls).toHaveLength(2 + 9 + 1 + 18);
    expect(urls.some((u) => u.startsWith("/territoires/communes/"))).toBe(false);
  });

  it("passe le seuil et le statut public en paramètres, jamais en dur", async () => {
    h.queryRaw.mockResolvedValueOnce([]);
    await shard5();
    const sql = h.queryRaw.mock.calls[0]![0] as { values: unknown[] };
    expect(sql.values).toEqual(expect.arrayContaining(["PUBLISHED", 1000]));
  });

  it("se purge avec les profils et avec la rubrique", async () => {
    h.queryRaw.mockResolvedValueOnce([]);
    await shard5();
    expect(h.cacheTag).toHaveBeenCalledWith(...SITEMAP_SHARD_TAGS[5]);
    expect(SITEMAP_SHARD_TAGS[5]).toEqual(["politicians", "territoires", "elections"]);
  });
});

describe("sitemap : départements sous /territoires (#1052)", () => {
  it("annonce la liste et chaque département à leur nouvelle adresse, jamais l'ancienne", async () => {
    h.queryRaw.mockResolvedValue([]);
    const urls: string[] = [];
    for (const id of ["0", "1", "2", "3", "4", "5"]) {
      urls.push(...(await sitemap({ id: Promise.resolve(id) })).map((e) => path(e.url)));
    }

    expect(urls).toContain("/territoires/departements");
    expect(urls).toContain("/territoires/departements/ille-et-vilaine");
    expect(urls).toContain("/territoires/departements/polynesie-francaise");
    expect(urls.filter((u) => u.startsWith("/departements"))).toEqual([]);
  });
});

describe("sitemap : protocole des décisions des conseils", () => {
  it("annonce la page de méthodologie dans le shard des pages statiques", async () => {
    const urls = (await shard0()).map((e) => path(e.url));
    expect(urls).toContain("/methodologie/decisions-territoires");
  });

  it("annonce les comptes des départements et régions publiés, sans ceux qui n'en ont pas", async () => {
    h.queryRaw.mockResolvedValueOnce([]);
    h.repereImportFindMany.mockResolvedValueOnce([
      {
        source: {
          resourceUrl: "https://data.ofgl.fr/explore/dataset/ofgl-base-regions-consolidee/",
        },
      },
      {
        source: {
          resourceUrl: "https://data.ofgl.fr/explore/dataset/ofgl-base-departements-consolidee/",
        },
      },
      {
        source: {
          resourceUrl: "https://data.ofgl.fr/explore/dataset/ofgl-base-communes-consolidee/",
        },
      },
    ]);
    const urls = (await shard5()).map((e) => path(e.url));
    const budget = urls.filter((u) => u.endsWith("/budget"));
    expect(budget).toContain("/territoires/regions/bretagne/budget");
    expect(budget).toContain("/territoires/departements/finistere/budget");
    // Mayotte (region) and the single collectivities (departments) only say why: left out.
    expect(budget).not.toContain("/territoires/regions/mayotte/budget");
    expect(budget.filter((u) => u.startsWith("/territoires/regions/"))).toHaveLength(17);
    expect(budget.filter((u) => u.startsWith("/territoires/departements/"))).toHaveLength(97);
    expect(budget.some((u) => u.startsWith("/territoires/communes/"))).toBe(false);
  });

  it("annonce les intercommunalités et les cantons retenus, à leur adresse lisible", async () => {
    h.queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { siren: "242900314", name: "Brest Métropole", lastmod: new Date("2026-11-29T00:00:00Z") },
      ])
      .mockResolvedValueOnce([
        { code: "2901", name: "Brest-1", lastmod: new Date("2026-10-12T00:00:00Z") },
        { code: "97101", name: "Les Abymes-1", lastmod: new Date("2026-10-12T00:00:00Z") },
      ]);
    const entries = await shard5();
    const urls = entries.map((e) => path(e.url));
    expect(urls).toContain("/territoires/intercommunalites/brest-metropole-242900314");
    expect(urls).toContain("/territoires/cantons/brest-1-2901");
    expect(urls).toContain("/territoires/cantons/les-abymes-1-97101");
    expect(
      urls.some((u) => u.startsWith("/territoires/intercommunalites/") && u.endsWith("/budget"))
    ).toBe(false);
    expect(entries.find((e) => e.url.endsWith("/brest-1-2901"))?.lastModified).toEqual(
      new Date("2026-10-12T00:00:00Z")
    );
  });
});
