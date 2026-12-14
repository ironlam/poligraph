import { describe, expect, it } from "vitest";
import { buildRetentionReviewWheres } from "@/lib/affairs/retention-review";
import { FAVORABLE_OUTCOME_STATUSES, OPEN_PROCEDURE_STATUSES } from "@/config/affair-retention";

const NOW = new Date("2026-12-12T00:00:00Z");

describe("revue de conservation des affaires (RGPD art. 5 et 10)", () => {
  const wheres = buildRetentionReviewWheres(NOW);

  it("ne porte que sur des affaires publiées", () => {
    for (const where of Object.values(wheres)) {
      expect(where.publicationStatus).toBe("PUBLISHED");
    }
  });

  it("vise les issues favorables jugées il y a plus de deux ans", () => {
    const w = wheres.issueFavorableAncienne;
    expect(w.status).toEqual({ in: [...FAVORABLE_OUTCOME_STATUSES] });
    expect(w.OR).toEqual([
      { verdictDate: { lt: new Date("2024-12-12T00:00:00Z") } },
      { verdictDate: null, updatedAt: { lt: new Date("2024-12-12T00:00:00Z") } },
    ]);
  });

  it("vise les condamnations définitives de plus de dix ans", () => {
    const w = wheres.condamnationDefinitiveAncienne;
    expect(w.status).toBe("CONDAMNATION_DEFINITIVE");
    expect(w.OR?.[0]).toEqual({ verdictDate: { lt: new Date("2016-12-12T00:00:00Z") } });
  });

  it("sépare issues favorables et procédures ouvertes", () => {
    const open = new Set(OPEN_PROCEDURE_STATUSES);
    expect(FAVORABLE_OUTCOME_STATUSES.some((s) => open.has(s))).toBe(false);
    expect(OPEN_PROCEDURE_STATUSES).not.toContain("CONDAMNATION_DEFINITIVE");
    expect(FAVORABLE_OUTCOME_STATUSES).toHaveLength(5);
  });

  it("ignore les personnes décédées, hors champ du RGPD (considérant 27)", () => {
    expect(wheres.personneHorsVieePublique.politician).toMatchObject({ deathDate: null });
  });
});
