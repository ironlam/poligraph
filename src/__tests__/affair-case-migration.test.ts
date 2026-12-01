import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Le dossier commun (#1479) arrive en production par un SQL manuel, pas par `db:push` (le diff
 * Prisma supprimerait l'index HNSW). Rien d'autre ne garde ce fichier et le schéma alignés.
 */
const root = process.cwd();
const schema = readFileSync(join(root, "prisma/schema.prisma"), "utf8");
const sql = readFileSync(join(root, "prisma/migrations/manual/2026-12-01-affair-case.sql"), "utf8")
  .replace(/--.*$/gm, "")
  .trim();

function model(name: string): string {
  const body = new RegExp(`^model ${name} \\{\\n([\\s\\S]*?)^\\}`, "m").exec(schema)?.[1];
  if (!body) throw new Error(`model ${name} introuvable`);
  return body;
}

function field(modelName: string, name: string): string | undefined {
  return model(modelName)
    .split("\n")
    .find((l) => new RegExp(`^\\s+${name}\\s`).test(l))
    ?.replace(/\/\/.*$/, "")
    .trim()
    .replace(/\s+/g, " ");
}

const statements = sql
  .split(";")
  .map((s) => s.trim().replace(/\s+/g, " "))
  .filter(Boolean);

describe("SQL manuel du dossier commun", () => {
  it("rattache une affaire à au plus un dossier, sans la supprimer avec lui", () => {
    expect(field("Affair", "caseId")).toBe("caseId String?");
    expect(field("Affair", "case")).toBe(
      "case AffairCase? @relation(fields: [caseId], references: [id], onDelete: SetNull)"
    );
    expect(model("Affair")).toMatch(/^\s+@@index\(\[caseId\]\)$/m);
    expect(statements).toContain(`ALTER TABLE "Affair" ADD COLUMN "caseId" TEXT`);
    expect(statements).toContain(`CREATE INDEX "Affair_caseId_idx" ON "Affair"("caseId")`);
    expect(statements).toContain(
      `ALTER TABLE "Affair" ADD CONSTRAINT "Affair_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "AffairCase"("id") ON DELETE SET NULL ON UPDATE CASCADE`
    );
  });

  it("crée la table avec les colonnes du modèle, slug unique", () => {
    const columns = model("AffairCase")
      .split("\n")
      .map((l) => /^\s+(\w+)\s/.exec(l)?.[1])
      .filter((c): c is string => !!c && c !== "affairs");
    expect(columns).toEqual(["id", "slug", "title", "summary", "createdAt", "updatedAt"]);
    const create = statements.find((s) => s.startsWith(`CREATE TABLE "AffairCase"`));
    for (const c of columns) expect(create).toContain(`"${c}"`);
    expect(statements).toContain(
      `CREATE UNIQUE INDEX "AffairCase_slug_key" ON "AffairCase"("slug")`
    );
  });

  it("ne porte ni statut, ni publication, ni implication (RGPD art. 10)", () => {
    expect(model("AffairCase")).not.toMatch(/status|publication|involvement/i);
  });

  it("ne supprime aucun index existant", () => {
    expect(sql).not.toMatch(/DROP\s/i);
  });
});
