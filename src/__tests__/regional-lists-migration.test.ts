import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Les listes régionales (Territoires v2, D32) arrivent en production par un SQL manuel, pas par
 * `db:push` (le diff Prisma supprimerait l'index HNSW). Rien d'autre ne garde ce fichier et le
 * schéma alignés.
 */
const root = process.cwd();
const schema = readFileSync(join(root, "prisma/schema.prisma"), "utf8");
const sql = readFileSync(
  join(root, "prisma/migrations/manual/2026-12-03-regional-lists.sql"),
  "utf8"
)
  .replace(/--.*$/gm, "")
  .trim();

function model(name: string): string {
  const body = new RegExp(`^model ${name} \\{\\n([\\s\\S]*?)^\\}`, "m").exec(schema)?.[1];
  if (!body) throw new Error(`model ${name} introuvable`);
  return body;
}

/** Scalar columns of a model: relation fields and `@@` lines carry no column. */
function columns(name: string, relations: string[]): string[] {
  return model(name)
    .split("\n")
    .map((l) => /^\s+(\w+)\s/.exec(l)?.[1])
    .filter((c): c is string => !!c && !relations.includes(c));
}

const statements = sql
  .split(";")
  .map((s) => s.trim().replace(/\s+/g, " "))
  .filter(Boolean);

const create = (table: string) =>
  statements.find((s) => s.startsWith(`CREATE TABLE "${table}"`)) ?? "";
const sqlColumns = (table: string) =>
  [...create(table).matchAll(/"(\w+)" [A-Z"]/g)]
    .map((m) => m[1]!)
    .filter((c) => c !== table && !c.endsWith("_pkey"));

describe("SQL manuel des listes régionales", () => {
  it("crée chaque table avec les colonnes de son modèle, ni plus ni moins", () => {
    expect(sqlColumns("RegionalList")).toEqual(
      columns("RegionalList", ["election", "candidacy", "members"])
    );
    expect(sqlColumns("RegionalListMember")).toEqual(
      columns("RegionalListMember", ["list", "politician"])
    );
  });

  it("ne garde du fichier officiel ni naissance ni profession", () => {
    expect(sqlColumns("RegionalListMember")).toEqual([
      "id",
      "listId",
      "sectionCode",
      "sectionLabel",
      "position",
      "lastName",
      "firstName",
      "gender",
      "isHead",
      "politicianId",
      "isElected",
      "createdAt",
      "updatedAt",
    ]);
  });

  it("arrive en brouillon : une liste importée n'est jamais publiée d'office", () => {
    expect(model("RegionalList")).toMatch(
      /publicationStatus\s+PublicationStatus\s+@default\(DRAFT\)/
    );
    expect(create("RegionalList")).toContain(
      `"publicationStatus" "PublicationStatus" NOT NULL DEFAULT 'DRAFT'`
    );
  });

  it("tient une liste par panneau et par tour, un candidat par rang de section", () => {
    expect(model("RegionalList")).toMatch(
      /@@unique\(\[electionId, regionCode, round, panelNumber\]\)/
    );
    expect(model("RegionalList")).toMatch(/@@unique\(\[candidacyId, round\]\)/);
    expect(model("RegionalListMember")).toMatch(/@@unique\(\[listId, sectionCode, position\]\)/);
    expect(statements).toContain(
      `CREATE UNIQUE INDEX "RegionalList_electionId_regionCode_round_panelNumber_key" ON "RegionalList"("electionId", "regionCode", "round", "panelNumber")`
    );
    expect(statements).toContain(
      `CREATE UNIQUE INDEX "RegionalList_candidacyId_round_key" ON "RegionalList"("candidacyId", "round")`
    );
    expect(statements).toContain(
      `CREATE UNIQUE INDEX "RegionalListMember_listId_sectionCode_position_key" ON "RegionalListMember"("listId", "sectionCode", "position")`
    );
    expect(statements).toContain(
      `CREATE INDEX "RegionalListMember_politicianId_idx" ON "RegionalListMember"("politicianId")`
    );
  });

  it("suit l'élection et la liste, mais ne supprime jamais un candidat avec une fiche", () => {
    const fk = (table: string, column: string) =>
      statements.find((s) => s.includes(`"${table}_${column}_fkey"`)) ?? "";
    expect(fk("RegionalList", "electionId")).toContain(
      `REFERENCES "Election"("id") ON DELETE CASCADE`
    );
    expect(fk("RegionalList", "candidacyId")).toContain(
      `REFERENCES "Candidacy"("id") ON DELETE CASCADE`
    );
    expect(fk("RegionalListMember", "listId")).toContain(
      `REFERENCES "RegionalList"("id") ON DELETE CASCADE`
    );
    expect(fk("RegionalListMember", "politicianId")).toContain(
      `REFERENCES "Politician"("id") ON DELETE SET NULL`
    );
  });

  it("ne touche à aucune table existante et ferme les deux nouvelles à `anon`", () => {
    expect(sql).not.toMatch(/DROP\s/i);
    expect(sql).not.toMatch(/ADD COLUMN/i);
    const altered = [...sql.matchAll(/ALTER TABLE "(\w+)"/g)].map((m) => m[1]);
    expect(new Set(altered)).toEqual(new Set(["RegionalList", "RegionalListMember"]));
    expect(statements).toContain(`ALTER TABLE "RegionalList" ENABLE ROW LEVEL SECURITY`);
    expect(statements).toContain(`ALTER TABLE "RegionalListMember" ENABLE ROW LEVEL SECURITY`);
    expect(sql).not.toMatch(/CREATE POLICY/i);
  });
});
