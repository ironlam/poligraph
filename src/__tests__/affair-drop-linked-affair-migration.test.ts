import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Lot 3 de #1479 : linkedAffairId quitte le schéma, puis la base par un SQL manuel appliqué
 * après le déploiement. Le diff Prisma porterait aussi la suppression de l'index HNSW.
 */
const root = process.cwd();
const schema = readFileSync(join(root, "prisma/schema.prisma"), "utf8");
const sql = readFileSync(
  join(root, "prisma/migrations/manual/2026-12-01-affair-drop-linked-affair-id.sql"),
  "utf8"
)
  .replace(/--.*$/gm, "")
  .replace(/\s+/g, " ");

describe("retrait de linkedAffairId", () => {
  it("n'est plus déclaré dans le schéma", () => {
    const code = schema.replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/linkedAffair|LinkedAffairs|linkedBy/);
  });

  it("refuse de supprimer une colonne qui porterait encore des valeurs", () => {
    expect(sql).toContain(`IF EXISTS (SELECT 1 FROM "Affair" WHERE "linkedAffairId" IS NOT NULL)`);
    expect(sql.indexOf("RAISE EXCEPTION")).toBeLessThan(sql.indexOf("DROP COLUMN"));
  });

  it("retire la clé étrangère, l'index puis la colonne, et rien d'autre", () => {
    const drops = [...sql.matchAll(/DROP (CONSTRAINT|INDEX|COLUMN) IF EXISTS "([^"]+)"/g)].map(
      (m) => `${m[1]} ${m[2]}`
    );
    expect(drops).toEqual([
      "CONSTRAINT Affair_linkedAffairId_fkey",
      "INDEX Affair_linkedAffairId_idx",
      "COLUMN linkedAffairId",
    ]);
    expect(sql).not.toMatch(/hnsw/i);
  });
});
