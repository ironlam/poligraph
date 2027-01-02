import { describe, expect, it } from "vitest";
import {
  budgetDossierYear,
  linkActivityToDossier,
  textNumberKey,
  type DossierLinkIndex,
} from "@/lib/interests/dossier-link";

const index: DossierLinkIndex = {
  financeByYear: new Map([[2026, "plf26"]]),
  socialSecurityByYear: new Map([[2026, "plfss26"]]),
  byTextNumber: new Map([["PION-1100", "pion1100"]]),
  legislatureStart: new Date("2024-07-18T00:00:00Z"),
};
const end2025 = { start: new Date("2025-01-01T00:00:00Z"), end: new Date("2025-12-31T00:00:00Z") };
const year2024 = { start: new Date("2024-01-01T00:00:00Z"), end: new Date("2024-12-31T00:00:00Z") };

describe("budgetDossierYear", () => {
  it("recognises the exact yearly titles only", () => {
    expect(budgetDossierYear("Projet de loi de finances pour 2026")).toEqual({
      kind: "finance",
      year: 2026,
    });
    expect(
      budgetDossierYear("Projet de loi de financement de la sécurité sociale pour 2026")
    ).toEqual({ kind: "socialSecurity", year: 2026 });
    expect(budgetDossierYear("Projet de loi de finances rectificative pour 2026")).toBeNull();
  });
});

describe("textNumberKey", () => {
  it("keeps the current legislature's initial AN texts", () => {
    expect(textNumberKey("PIONANR5L17B1100")).toBe("PION-1100");
    expect(textNumberKey("PRJLANR5L17B1906")).toBe("PRJL-1906");
    expect(textNumberKey("PIONANR5L16B1100")).toBeNull();
    expect(textNumberKey(null)).toBeNull();
  });
});

describe("linkActivityToDossier", () => {
  it("links the yearly budget texts, social security first", () => {
    expect(linkActivityToDossier("Amendements au PLFSS 2026", end2025, index)).toEqual({
      dossierId: "plfss26",
      rule: "BUDGET_YEAR",
    });
    expect(
      linkActivityToDossier("Projet de loi de finances pour 2026 : fiscalité", end2025, index)
    ).toEqual({ dossierId: "plf26", rule: "BUDGET_YEAR" });
  });

  it("leaves amending budget laws out", () => {
    expect(linkActivityToDossier("PLF 2026 de fin de gestion", end2025, index)).toBeNull();
  });

  it("links a text number of the current legislature, never a Sénat one", () => {
    expect(linkActivityToDossier("Proposition de loi n° 1100", end2025, index)).toEqual({
      dossierId: "pion1100",
      rule: "TEXT_NUMBER",
    });
    expect(linkActivityToDossier("Proposition de loi n° 1100 au Sénat", end2025, index)).toBeNull();
    expect(linkActivityToDossier("Proposition de loi n° 1100", year2024, index)).toBeNull();
  });

  it("honours a legislature named by the fiche", () => {
    expect(
      linkActivityToDossier("Proposition de loi n° 1100 (XVIe législature)", end2025, index)
    ).toBeNull();
    expect(
      linkActivityToDossier("Proposition de loi n° 1100 (17e législature)", year2024, index)
    ).toEqual({ dossierId: "pion1100", rule: "TEXT_NUMBER" });
  });

  it("links nothing on a guess", () => {
    expect(linkActivityToDossier("Réforme des retraites", end2025, index)).toBeNull();
  });
});
