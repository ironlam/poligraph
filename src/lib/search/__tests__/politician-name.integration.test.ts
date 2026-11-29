// @vitest-environment node
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi, describe } from "vitest";
import { assertLocalTestDb, describeIfLocalDb } from "@/test/db-guard";
import { PrismaClient } from "@/generated/prisma";
import { PrismaPg } from "@prisma/adapter-pg";

// Runs the committed migration (function, trigger, backfill) against a disposable database
// initialized with prisma db push, which knows the column and its index but not the trigger.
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
  "prisma/migrations/20261129100000_politician_search_name_skip_unchanged/migration.sql",
];

const PEOPLE = [
  { id: "ps-melenchon", first: "Jean-Luc", last: "Mélenchon", score: 530 },
  { id: "ps-le-pen", first: "Marine", last: "Le Pen", score: 740 },
  { id: "ps-lanchon", first: "Jean Robert", last: "Lanchon", score: 270 },
  { id: "ps-bardella", first: "Jordan", last: "Bardella", score: 740 },
  { id: "ps-bardelli", first: "Marc", last: "Bardelli", score: 270 },
  { id: "ps-odoul-julien", first: "Julien", last: "Odoul", score: 735 },
  { id: "ps-odoul-francois", first: "François", last: "Odoul", score: 270 },
  { id: "ps-philippot", first: "Florian", last: "Philippot", score: 414 },
  { id: "ps-baptiste", first: "Philippe", last: "Baptiste", score: 704 },
];

describeSearchDb("recherche de personnes par le nom (base jetable)", () => {
  let pool: Pool;
  let db: PrismaClient;
  let search: typeof import("../politician-name");

  beforeAll(async () => {
    assertLocalTestDb();
    pool = new Pool({ connectionString: url });
    db = new PrismaClient({ adapter: new PrismaPg(pool) });
    await pool.query(
      `DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF; IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF; END $$`
    );
    for (const migration of MIGRATIONS) await pool.query(readFileSync(migration, "utf8"));
    await pool.query(`DELETE FROM "Politician" WHERE id LIKE 'ps-%'`);
    for (const p of PEOPLE) {
      await pool.query(
        `INSERT INTO "Politician" (id, slug, "firstName", "lastName", "fullName", "prominenceScore",
           "publicationStatus", "updatedAt")
         VALUES ($1, $1, $2, $3, $2 || ' ' || $3, $4, 'PUBLISHED', now())`,
        [p.id, p.first, p.last, p.score]
      );
    }
    search = await import("../politician-name");
  });

  afterAll(async () => {
    await pool?.query(`DELETE FROM "Politician" WHERE id LIKE 'ps-%'`);
    await db?.$disconnect();
    await pool?.end();
  });

  async function firstId(query: string) {
    const result = await search.searchPoliticianIdsByName(query, { limit: 8 });
    return { first: result.ids[0], matchKind: result.matchKind };
  }

  it("le trigger écrit le nom normalisé, le nom compacté et les alias", async () => {
    await pool.query(
      `UPDATE "Politician" SET aliases = ARRAY['Marion Anne'] WHERE id = 'ps-le-pen'`
    );
    const { rows } = await pool.query(
      `SELECT "searchName" FROM "Politician" WHERE id = 'ps-le-pen'`
    );
    expect(rows[0].searchName).toBe("marine le pen lepen marion anne");
  });

  it("ne recalcule pas le nom quand une écriture ne le touche pas, et écrase une valeur forcée", async () => {
    await pool.query(`UPDATE "Politician" SET "prominenceScore" = 741 WHERE id = 'ps-le-pen'`);
    await pool.query(`UPDATE "Politician" SET "searchName" = 'faux' WHERE id = 'ps-le-pen'`);
    const { rows } = await pool.query(
      `SELECT "searchName" FROM "Politician" WHERE id = 'ps-le-pen'`
    );
    expect(rows[0].searchName).toBe("marine le pen lepen marion anne");
  });

  it("trouve sans accent, dans le désordre, avec ou sans trait d'union", async () => {
    expect(await firstId("melenchon")).toEqual({ first: "ps-melenchon", matchKind: "exact" });
    expect(await firstId("jean luc melenchon")).toEqual({
      first: "ps-melenchon",
      matchKind: "exact",
    });
    expect(await firstId("Mélenchon Jean-Luc")).toEqual({
      first: "ps-melenchon",
      matchKind: "exact",
    });
    expect(await firstId("lepen")).toEqual({ first: "ps-le-pen", matchKind: "exact" });
  });

  it("départage les homonymes par notoriété", async () => {
    expect((await firstId("odoul")).first).toBe("ps-odoul-julien");
  });

  it("rattrape une faute de frappe seulement quand rien ne correspond exactement", async () => {
    expect(await firstId("melanchon")).toEqual({ first: "ps-melenchon", matchKind: "approximate" });
    expect(await firstId("bardela")).toEqual({ first: "ps-bardella", matchKind: "approximate" });
    expect((await firstId("philipot")).first).toBe("ps-philippot");
  });

  it("le filtre de listing compte toutes les fiches, sans plafond d'ids", async () => {
    const where = search.lexicalNameWhere("Jean");
    expect(where).not.toBeNull();
    const ids = await db.politician.findMany({
      where: { AND: [{ id: { startsWith: "ps-" } }, where!] },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    expect(ids.map((p) => p.id)).toEqual(["ps-lanchon", "ps-melenchon"]);
  });

  it("n'expose jamais une fiche non publiée", async () => {
    await pool.query(
      `UPDATE "Politician" SET "publicationStatus" = 'DRAFT' WHERE id = 'ps-bardella'`
    );
    const result = await search.searchPoliticianIdsByName("bardella", { limit: 8 });
    expect(result.ids).not.toContain("ps-bardella");
    await pool.query(
      `UPDATE "Politician" SET "publicationStatus" = 'PUBLISHED' WHERE id = 'ps-bardella'`
    );
  });
});
