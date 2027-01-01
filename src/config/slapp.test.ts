import { describe, expect, it } from "vitest";
import {
  SLAPP_CRITERIA,
  type SlappCriteriaPayload,
  type QualificationRule,
  SLAPP_DIRECTIVE_EU,
  SLAPP_DECREE_FR,
  isSlappPublishableStatus,
} from "./slapp";

describe("slapp config", () => {
  describe("SLAPP_CRITERIA", () => {
    it("contient exactement les 5 critères de la spec", () => {
      expect(SLAPP_CRITERIA).toHaveLength(5);
      expect(SLAPP_CRITERIA.map((c) => c.id)).toEqual([
        "asymmetry",
        "publicInterest",
        "disproportion",
        "outcomeUnfavorable",
        "externalQualification",
      ]);
    });

    it("chaque critère a un label français et une description", () => {
      for (const criterion of SLAPP_CRITERIA) {
        expect(criterion.label.length).toBeGreaterThan(0);
        expect(criterion.description.length).toBeGreaterThan(0);
      }
    });

    it("seul le critère 5 expose le flag isExternalQualifier", () => {
      const externalOnly = SLAPP_CRITERIA.filter((c) => c.isExternalQualifier);
      expect(externalOnly).toHaveLength(1);
      expect(externalOnly[0]!.id).toBe("externalQualification");
    });
  });

  describe("SLAPP_DIRECTIVE_EU", () => {
    it("référence la directive UE 2024/1069", () => {
      expect(SLAPP_DIRECTIVE_EU.identifier).toBe("2024/1069");
      expect(SLAPP_DIRECTIVE_EU.url).toMatch(/^https:\/\/eur-lex\.europa\.eu\//);
    });
  });

  describe("SlappCriteriaPayload type contract", () => {
    it("accepte un payload valide avec critères verifiés et sources", () => {
      const payload: SlappCriteriaPayload = {
        asymmetry: { met: true, note: "Plaignant: élu, défendeur: journaliste" },
        publicInterest: { met: true, note: "Critique politique" },
        disproportion: { met: true, note: "100k€ demandés vs 1k€ préjudice" },
        outcomeUnfavorable: { met: false, note: "En cours" },
        externalQualification: {
          met: true,
          source: "https://rsf.org/fr/case-x",
          qualifierName: "RSF",
        },
        qualificationRule: "3of5",
      };
      expect(payload.qualificationRule).toBe("3of5");
    });
  });

  describe("QualificationRule type", () => {
    it("accepte les deux valeurs autorisées", () => {
      const a: QualificationRule = "3of5";
      const b: QualificationRule = "criterion5_only";
      expect([a, b]).toContain("3of5");
    });
  });

  describe("SLAPP_DECREE_FR", () => {
    it("référence le décret 2026-337 sur Légifrance, en vigueur le 7 mai 2026", () => {
      expect(SLAPP_DECREE_FR.identifier).toBe("2026-337");
      expect(SLAPP_DECREE_FR.url).toMatch(/^https:\/\/www\.legifrance\.gouv\.fr\//);
      expect(SLAPP_DECREE_FR.inForceFrom).toBe("2026-05-07");
    });
  });

  describe("isSlappPublishableStatus", () => {
    it("publie les procédures closes", () => {
      for (const status of [
        "CONDAMNATION_DEFINITIVE",
        "RELAXE",
        "ACQUITTEMENT",
        "NON_LIEU",
        "PRESCRIPTION",
        "CLASSEMENT_SANS_SUITE",
        "INSTRUCTION_CLOTUREE_SANS_MISE_EN_EXAMEN",
      ] as const) {
        expect(isSlappPublishableStatus(status), status).toBe(true);
      }
    });

    it("exclut les procédures en cours et les jugements susceptibles de recours", () => {
      for (const status of [
        "PLAINTE_DEPOSEE",
        "ENQUETE_PRELIMINAIRE",
        "INSTRUCTION",
        "PROCES_EN_COURS",
        "CONDAMNATION_PREMIERE_INSTANCE",
        "APPEL_EN_COURS",
        "POURVOI_EN_CASSATION",
      ] as const) {
        expect(isSlappPublishableStatus(status), status).toBe(false);
      }
    });
  });
});
