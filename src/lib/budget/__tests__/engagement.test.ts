import { describe, expect, it } from "vitest";
import {
  classifyBudgetScrutinInDossier,
  isDefinitiveReadingEngagement,
  isEngagementTitle,
  motionRejectsText,
  textRejectedByMotion,
} from "@/lib/budget/textes";

// Titles published by the Assemblée nationale and the Sénat in December 2026.
const MOTION =
  "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par M. Boris Vallaud et 60 députés.";
const DEFINITIVE_PLF =
  "Engagement de la responsabilité du Gouvernement sur le vote en lecture définitive du projet de loi de finances pour 2027";
const PART_PLFSS =
  "Engagement de la responsabilité du Gouvernement sur la troisième partie et l'ensemble du projet de loi de financement de la sécurité sociale pour 2027";

describe("titre d'engagement de la responsabilité", () => {
  it("reconnaît un engagement, et la lecture définitive seulement quand le titre la nomme", () => {
    expect(isEngagementTitle(DEFINITIVE_PLF)).toBe(true);
    expect(isEngagementTitle("Projet de loi de finances pour 2027")).toBe(false);
    expect(isEngagementTitle(null)).toBe(false);
    expect(isDefinitiveReadingEngagement(DEFINITIVE_PLF)).toBe(true);
    expect(isDefinitiveReadingEngagement(PART_PLFSS)).toBe(false);
    // The reading named by a bill title says nothing about an engagement.
    expect(
      isDefinitiveReadingEngagement("Projet de loi de finances pour 2027 (lecture définitive)")
    ).toBe(false);
  });

  it("range la motion sous le texte de l'engagement, avant celui de son dossier", () => {
    const housing = "La relance et la décentralisation du logement";
    expect(classifyBudgetScrutinInDossier(MOTION, housing, DEFINITIVE_PLF)).toEqual({
      texte: "PLF",
      year: 2027,
      etape: "CENSURE_49_3",
    });
    expect(classifyBudgetScrutinInDossier(MOTION, null, PART_PLFSS)?.texte).toBe("PLFSS");
    expect(classifyBudgetScrutinInDossier(MOTION, housing, null)).toBeNull();
  });

  it("ne lit pas comme engagement un libellé qui n'en est pas un", () => {
    expect(
      classifyBudgetScrutinInDossier(MOTION, null, "Projet de loi de finances pour 2027")
    ).toBeNull();
  });
});

describe("motion dont l'adoption rejette le texte", () => {
  const question =
    "sur la motion n° I-10, présentée par Mme Christine Lavarde au nom de la commission des finances, tendant à opposer la question préalable au projet de loi de finances pour 2027 (nouvelle lecture)";

  it("reconnaît la question préalable, le rejet préalable et l'exception d'irrecevabilité", () => {
    expect(motionRejectsText(question)).toBe(true);
    expect(motionRejectsText("la motion de rejet préalable, déposée par M. Boris Vallaud")).toBe(
      true
    );
    expect(motionRejectsText("l'exception d\u2019irrecevabilité")).toBe(true);
    expect(motionRejectsText("la motion de renvoi en commission")).toBe(false);
  });

  it("ne dit le texte rejeté que pour une telle motion adoptée", () => {
    const base = { etape: "MOTION", title: question, chamber: "SENAT" } as const;
    expect(textRejectedByMotion({ ...base, result: "ADOPTED" })).toBe("texte rejeté par le Sénat");
    expect(textRejectedByMotion({ ...base, result: "REJECTED" })).toBeNull();
    expect(
      textRejectedByMotion({ ...base, chamber: "AN", result: "ADOPTED", etape: "ENSEMBLE" })
    ).toBeNull();
  });
});
