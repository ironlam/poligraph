import { describe, expect, it } from "vitest";
import {
  DOSSIER_MIN_PROCEDURE_STAGES,
  countProcedureStages,
  dossierRobotsMetadata,
  isIndexableDossier,
  type DossierIndexSignals,
} from "../dossier-robots";

const filedOnly: DossierIndexSignals = {
  scrutinCount: 0,
  amendmentCount: 0,
  adopted: false,
  publicMeasureCount: 0,
  procedureStages: 1,
};

describe("isIndexableDossier", () => {
  it("retire un dossier déposé sans suite", () => {
    expect(isIndexableDossier(filedOnly)).toBe(false);
    expect(dossierRobotsMetadata(filedOnly)).toEqual({
      robots: { index: false, follow: true },
    });
  });

  it.each([
    ["un scrutin", { scrutinCount: 1 }],
    ["un amendement", { amendmentCount: 1 }],
    ["une adoption", { adopted: true }],
    ["une mesure 2027 publiée qui s'y rattache", { publicMeasureCount: 1 }],
    ["une deuxième lecture", { procedureStages: DOSSIER_MIN_PROCEDURE_STAGES }],
  ])("garde un dossier qui porte %s", (_label, signal) => {
    const signals = { ...filedOnly, ...signal };
    expect(isIndexableDossier(signals)).toBe(true);
    expect(dossierRobotsMetadata(signals)).toEqual({});
  });
});

describe("countProcedureStages", () => {
  it("compte les étapes de premier niveau, pas les actes imbriqués", () => {
    const timeline = [
      { code: "AN1", children: [{ code: "AN1-DEPOT" }, { code: "AN1-COM" }] },
      { code: "SN1", children: [] },
    ];
    expect(countProcedureStages(timeline)).toBe(2);
  });

  it("compte zéro pour une frise absente ou mal formée", () => {
    expect(countProcedureStages(null)).toBe(0);
    expect(countProcedureStages({ code: "AN1" })).toBe(0);
  });
});
