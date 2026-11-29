// @vitest-environment node
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma";
import { assertLocalTestDb, describeIfLocalDb } from "@/test/db-guard";

// Runs the committed migrations (normalization function, then the expression indexes) against
// the disposable database of the "Manual SQL guarantees" job, initialized with prisma db push.
const url = process.env.POLITICIAN_SEARCH_TEST_DATABASE_URL;
let describeSearchDb = describe.skip;
if (url) describeSearchDb = describeIfLocalDb;
if (url) {
  const target = new URL(url);
  if (
    target.hostname !== "127.0.0.1" ||
    target.port !== "55485" ||
    target.pathname !== "/alias_test" ||
    url !== process.env.DATABASE_URL
  )
    throw new Error("A dedicated local alias_test database is required");
}

vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@/generated/prisma");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  return {
    db: new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.POLITICIAN_SEARCH_TEST_DATABASE_URL }),
    }),
  };
});

const MIGRATIONS = [
  "prisma/migrations/20261129090000_politician_search_name/migration.sql",
  "prisma/migrations/20261129120000_search_text_indexes/migration.sql",
];

const COMMUNES = [
  { id: "se-13055", name: "Marseille", population: 870000 },
  { id: "se-42218", name: "Saint-Étienne", population: 170000 },
  { id: "se-95176", name: "Cormeilles-en-Parisis", population: 25000 },
  { id: "se-75056", name: "Paris", population: 2100000 },
  { id: "se-12145", name: "Montgolfier", population: 300 },
];

const SCRUTINS = [
  {
    id: "se-s1",
    title: "Projet de loi de réforme des retraites (vote solennel)",
    date: "2023-03-20",
  },
  { id: "se-s2", title: "Motion de censure, article 49 alinéa 3", date: "2023-03-20" },
  { id: "se-s3", title: "Amendement sur la préretraite progressive", date: "2022-01-10" },
];

describeSearchDb("moteur de recherche commun (base jetable)", () => {
  let pool: Pool;
  let engine: typeof import("../engine");
  let db: typeof import("@/lib/db").db;

  beforeAll(async () => {
    assertLocalTestDb();
    pool = new Pool({ connectionString: url });
    await pool.query(
      `DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF; IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF; END $$`
    );
    for (const migration of MIGRATIONS) await pool.query(readFileSync(migration, "utf8"));
    await pool.query(`DELETE FROM "Commune" WHERE id LIKE 'se-%'`);
    await pool.query(`DELETE FROM "Scrutin" WHERE id LIKE 'se-%'`);
    for (const c of COMMUNES) {
      await pool.query(
        `INSERT INTO "Commune" (id, name, "departmentCode", population)
         VALUES ($1, $2, '99', $3)`,
        [c.id, c.name, c.population]
      );
    }
    for (const s of SCRUTINS) {
      await pool.query(
        `INSERT INTO "Scrutin" (id, "externalId", title, "votingDate", legislature,
           "votesFor", "votesAgainst", "votesAbstain", result, "updatedAt")
         VALUES ($1, $1, $2, $3, 16, 0, 0, 0, 'ADOPTED', now())`,
        [s.id, s.title, s.date]
      );
    }
    engine = await import("../engine");
    ({ db } = await import("@/lib/db"));
  });

  afterAll(async () => {
    await pool?.query(`DELETE FROM "Commune" WHERE id LIKE 'se-%'`);
    await pool?.query(`DELETE FROM "Scrutin" WHERE id LIKE 'se-%'`);
    await db?.$disconnect();
    await pool?.end();
  });

  async function communes(query: string) {
    const parsed = engine.parseSearchQuery(query, "name");
    if (!parsed) return { ids: [], matchKind: "exact" };
    const { rows, matchKind } = await engine.searchWithFallback(
      engine.SEARCH_FIELDS.communeName,
      parsed,
      ({ where, order }) =>
        db.$queryRaw<{ id: string }[]>(Prisma.sql`
          SELECT c.id FROM "Commune" c
          WHERE c.id LIKE 'se-%' AND ${where}
          ORDER BY ${order}, c.population DESC NULLS LAST
        `)
    );
    return { ids: rows.map((r) => r.id), matchKind };
  }

  async function scrutins(query: string) {
    const parsed = engine.parseSearchQuery(query, "text");
    if (!parsed) return [];
    const { where, rank } = engine.lexicalMatch(engine.SEARCH_FIELDS.scrutinTitle, parsed);
    const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT s.id FROM "Scrutin" s
      WHERE s.id LIKE 'se-%' AND ${where}
      ORDER BY ${rank} DESC, s."votingDate" DESC, s.id
    `);
    return rows.map((r) => r.id);
  }

  it("trouve sans accent ni trait d'union, le nom qui commence par la saisie d'abord", async () => {
    expect(await communes("saint etienne")).toEqual({ ids: ["se-42218"], matchKind: "exact" });
    expect(await communes("Paris")).toEqual({
      ids: ["se-75056", "se-95176"],
      matchKind: "exact",
    });
  });

  it("n'accepte un mot court qu'en début de mot", async () => {
    expect((await communes("gol")).ids).toEqual([]);
    expect((await communes("mon")).ids).toEqual(["se-12145"]);
  });

  it("rattrape une faute de frappe seulement quand rien ne correspond exactement", async () => {
    expect(await communes("marseile")).toEqual({ ids: ["se-13055"], matchKind: "approximate" });
  });

  it("cherche chaque mot d'un titre, dans le désordre, sans les mots outils", async () => {
    expect(await scrutins("retraites réforme")).toEqual(["se-s1"]);
    expect(await scrutins("la retraite")).toEqual(["se-s1", "se-s3"]);
    expect(await scrutins("49 3")).toEqual(["se-s2"]);
  });

  it("l'index d'expression sert la passe lexicale et la passe approchante", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL enable_seqscan = off");
      const lexical = await client.query(
        `EXPLAIN SELECT id FROM "Scrutin"
         WHERE public.search_name_normalize("title") LIKE '%retraite%'`
      );
      const approximate = await client.query(
        `EXPLAIN SELECT id FROM "Commune"
         WHERE 'marseile' <<% public.search_name_normalize("name")`
      );
      const plan = (r: { rows: Record<string, string>[] }) =>
        r.rows.map((row) => Object.values(row)[0]).join("\n");
      expect(plan(lexical)).toContain("Scrutin_title_search_trgm_idx");
      expect(plan(approximate)).toContain("Commune_name_search_trgm_idx");
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  });
});
