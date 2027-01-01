import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";

// #572: the sitemap shards were served as static artefacts that tag invalidation
// could not reach, so a depublished affair stayed announced to crawlers. The
// route envelope must therefore render per request, while the builders keep
// their cached, tagged data. This test guards the pairing, not the wording:
// it calls the route and watches the order of the calls it makes.

const h = vi.hoisted(() => {
  const calls: string[] = [];
  const electionFindUnique = vi.fn(async () => null as { id: string } | null);
  const affairFindMany = vi.fn(async () => [] as unknown[]);
  const dbHandler: ProxyHandler<Record<string, unknown>> = {
    get(_t, model: string) {
      if (model === "affair") {
        return {
          findMany: affairFindMany,
          findFirst: async () => null,
          // getSlappStats: the gag lawsuits page is listed only once a case is public.
          count: async () => 0,
          groupBy: async () => [],
        };
      }
      if (model === "election") return { findUnique: electionFindUnique, findMany: async () => [] };
      if (model === "$queryRaw" || model === "$queryRawUnsafe") {
        return async () => {
          calls.push(`db.${model}`);
          return [];
        };
      }
      return new Proxy(
        {},
        {
          get(_m, method: string) {
            return async () => {
              calls.push(`db.${model}.${method}`);
              return method === "findFirst" || method === "findUnique" ? null : [];
            };
          },
        }
      );
    },
  };
  return {
    calls,
    electionFindUnique,
    affairFindMany,
    connection: vi.fn(async () => {
      calls.push("connection");
    }),
    cacheTag: vi.fn((...tags: string[]) => {
      calls.push(`cacheTag(${tags.join(",")})`);
    }),
    cacheLife: vi.fn((profile: string) => {
      calls.push(`cacheLife(${profile})`);
    }),
    db: new Proxy({}, dbHandler),
  };
});

vi.mock("next/server", () => ({ connection: h.connection }));
vi.mock("next/cache", () => ({ cacheTag: h.cacheTag, cacheLife: h.cacheLife }));
vi.mock("@/lib/db", () => ({ db: h.db }));

import sitemap, { generateSitemaps } from "@/app/sitemap";
import { SITEMAP_SHARD_IDS, SITEMAP_SHARD_TAGS } from "@/lib/seo/sitemap-tags";

beforeEach(() => {
  h.calls.length = 0;
  h.affairFindMany.mockResolvedValue([]);
  vi.clearAllMocks();
  h.electionFindUnique.mockResolvedValue(null);
});

describe("the sitemap route renders per request", () => {
  it("awaits a request-time API before touching the database", async () => {
    await sitemap({ id: Promise.resolve("1") });

    expect(h.connection).toHaveBeenCalledTimes(1);

    const firstDb = h.calls.findIndex((c) => c.startsWith("db."));
    const connectionAt = h.calls.indexOf("connection");
    expect(connectionAt).toBe(0);
    expect(firstDb).toBeGreaterThan(connectionAt);
  });

  it("opts out on every shard, not just the affairs one", async () => {
    for (const { id } of await generateSitemaps()) {
      h.calls.length = 0;
      h.connection.mockClear();
      await sitemap({ id: Promise.resolve(String(id)) });
      expect(h.connection, `shard ${id}`).toHaveBeenCalledTimes(1);
    }
  });

  it("keeps the data builders cached and tagged", async () => {
    for (const [shard, tags] of Object.entries(SITEMAP_SHARD_TAGS)) {
      h.calls.length = 0;
      await sitemap({ id: Promise.resolve(shard) });

      expect(h.cacheTag, `shard ${shard}`).toHaveBeenCalledWith(...tags);
      expect(h.cacheLife, `shard ${shard}`).toHaveBeenCalledWith("synced");
    }
  });

  it("le shard 6 est invalidé avec la publication de la fiche candidat", async () => {
    h.electionFindUnique.mockResolvedValue({ id: "presidentielle-1" });
    await sitemap({ id: Promise.resolve("6") });
    expect(h.cacheTag).toHaveBeenCalledWith("election-candidacies:presidentielle-1");
  });

  it("declares the tags before reading, so the read is what gets cached", async () => {
    await sitemap({ id: Promise.resolve("1") });

    const tagAt = h.calls.findIndex((c) => c.startsWith("cacheTag("));
    const firstDb = h.calls.findIndex((c) => c.startsWith("db."));
    expect(tagAt).toBeGreaterThanOrEqual(0);
    expect(firstDb).toBeGreaterThan(tagAt);
  });

  it("exposes exactly seven shards (6: the indexable fact-checks)", async () => {
    expect(await generateSitemaps()).toEqual([
      { id: 0 },
      { id: 1 },
      { id: 2 },
      { id: 3 },
      { id: 4 },
      { id: 5 },
      { id: 6 },
    ]);
  });

  it("returns nothing for an unknown shard rather than throwing", async () => {
    await expect(sitemap({ id: Promise.resolve("9") })).resolves.toEqual([]);
  });

  it("keeps every server-rendered statistics section discoverable", async () => {
    const urls = (await sitemap({ id: Promise.resolve("0") })).map((entry) => entry.url);
    expect(urls).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/\/statistiques$/),
        expect.stringMatching(/\/statistiques\/factchecks$/),
        expect.stringMatching(/\/statistiques\/legislatif$/),
        expect.stringMatching(/\/statistiques\/participation$/),
      ])
    );
  });
});

describe("the shard table calls its builders at request time", () => {
  // The builders are "use cache" functions, which the Next compiler turns into variables: a table
  // holding them directly read each one before its initialisation, and on 2026-11-22 every shard
  // shipped as an empty <urlset> in production. Vitest does not apply that transform, so the tests
  // above stayed green; this guard reads the table itself.
  it("wraps every builder in a function instead of storing it", () => {
    const src = readFileSync(join(process.cwd(), "src/app/sitemap.ts"), "utf8");
    const start = src.indexOf("const SHARD_BUILDERS");
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(src.indexOf("{", src.indexOf("=", start)) + 1, src.indexOf("};", start));
    const entries = body
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^\d+:/.test(line));
    expect(entries).toHaveLength(SITEMAP_SHARD_IDS.length);
    for (const entry of entries) expect(entry).toMatch(/^\d+: \(\) => build\w+\(\),$/);
  });
});

describe("the scrutins shard", () => {
  it("announces the motions de censure page, whatever the scrutins returned", async () => {
    const entries = await sitemap({ id: Promise.resolve("3") });
    expect(entries.map((e) => e.url)).toContain(
      "https://poligraph.fr/parlement/motions-de-censure"
    );
  });
});

describe("affair sitemap freshness", () => {
  it("annonce la publication d'une étape récente avec le filtre public", async () => {
    const june = new Date("2026-06-05");
    const november = new Date("2026-11-30");
    h.affairFindMany.mockResolvedValueOnce([
      {
        slug: "affaire-test",
        createdAt: june,
        verifiedAt: june,
        updatedAt: june,
        events: [
          { status: "PUBLISHED", publishedAt: november, createdAt: november, updatedAt: november },
        ],
      },
    ]);
    const entries = await sitemap({ id: Promise.resolve("1") });
    expect(entries.find((e) => e.url.endsWith("/affaires/affaire-test"))?.lastModified).toEqual(
      november
    );
    expect(h.affairFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          events: expect.objectContaining({ where: { status: "PUBLISHED" } }),
        }),
      })
    );
  });
});

describe("the dossiers shard", () => {
  it("announces every dossier: the read has no row cap", () => {
    const source = readFileSync(join(process.cwd(), "src/app/sitemap.ts"), "utf8");
    const start = source.indexOf("async function buildDossiersSitemap");
    const builder = source.slice(start, source.indexOf("\n}\n", start));

    expect(builder).toContain("db.legislativeDossier.findMany");
    expect(builder).not.toMatch(/\btake:/);
  });
});
