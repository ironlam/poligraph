import { describe, expect, it } from "vitest";
import {
  constitutionalConclusion,
  decisionOutcome,
  toConstitutionalDecision,
} from "../constitutional-decision";

// Shape of the CC-CONCLUSION act in the AN file (dossier DLR5L17N51052, 17th legislature).
const AN_CONCLUSION = {
  "@xsi:type": "ConclusionEtapeCC_Type",
  uid: "L17-VD226714CCC",
  codeActe: "CC-CONCLUSION",
  libelleActe: { nomCanonique: "Conclusion du conseil constitutionnel" },
  organeRef: "PO76034",
  dateActe: "2025-07-17T00:00:00.000+02:00",
  actesLegislatifs: null,
  statutConclusion: { fam_code: "TCD01", libelle: "Conforme" },
  urlConclusion: "http://www.conseil-constitutionnel.fr/decision/2025/2025889DC.htm",
  numDecision: "889",
  anneeDecision: "2025",
};

describe("décision du Conseil constitutionnel", () => {
  it("garde la décision d'un acte CC-CONCLUSION de l'open data AN", () => {
    expect(constitutionalConclusion(AN_CONCLUSION)).toEqual({
      conclusion: { code: "TCD01", label: "Conforme" },
      url: "http://www.conseil-constitutionnel.fr/decision/2025/2025889DC.htm",
      reference: "2025-889 DC",
    });
  });

  it("n'ajoute rien aux autres actes", () => {
    expect(
      constitutionalConclusion({
        ...AN_CONCLUSION,
        codeActe: "AN1-DEBATS-DEC",
        statutConclusion: { fam_code: "TSORTF01", libelle: "adopté" },
      })
    ).toEqual({});
  });

  it("relit l'entrée de la chronologie et passe le lien en https", () => {
    const decision = toConstitutionalDecision({
      code: "CC-CONCLUSION",
      date: "2025-07-17T00:00:00.000+02:00",
      ...constitutionalConclusion(AN_CONCLUSION),
    });
    expect(decision).toEqual({
      code: "TCD01",
      label: "Conforme",
      date: "2025-07-17T00:00:00.000+02:00",
      url: "https://www.conseil-constitutionnel.fr/decision/2025/2025889DC.htm",
      reference: "2025-889 DC",
    });
    expect(decisionOutcome(decision!)).toBe("conforme à la Constitution");
  });

  it("refuse une entrée sans décision", () => {
    expect(toConstitutionalDecision(null)).toBeNull();
    expect(toConstitutionalDecision({ code: "CC-CONCLUSION" })).toBeNull();
    expect(toConstitutionalDecision({ code: "CC-SAISIE-AN" })).toBeNull();
  });

  it("reprend le mot de l'AN pour un code qu'elle ajouterait", () => {
    expect(
      decisionOutcome({
        code: "TCD09",
        label: "Irrecevable",
        date: null,
        url: null,
        reference: null,
      })
    ).toBe("irrecevable");
  });
});
