import { describe, expect, it } from "vitest";
import { candidateDescription, candidateTitle } from "../candidate-description";

const candidacy = {
  status: "DECLARE" as const,
  partyLabel: null,
  declaredAt: null,
  programmeIdentified: false,
};

describe("candidateDescription", () => {
  it("preserves generic wording below ten published measures", () => {
    expect(
      candidateDescription("Personne Test", {
        measureCount: 9,
        themesCoveredCount: 1,
        topThemes: ["RETRAITES"],
        ...candidacy,
      })
    ).toBe(
      "Les mesures documentées de Personne Test pour la présidentielle 2027, par thème, avec leurs sources."
    );
  });
  it.each([
    "David Lisnard",
    "Jean-Luc Mélenchon",
    "Marine Le Pen",
    "Marine Tondelier",
    "Édouard Philippe",
  ])("applies one neutral template to %s", (name) => {
    const text = candidateDescription(name, {
      measureCount: 406,
      themesCoveredCount: 16,
      topThemes: ["RETRAITES", "SECURITE_JUSTICE", "ECONOMIE_BUDGET"],
      ...candidacy,
    });
    expect(text).toContain(
      `406 mesures documentées ${name.startsWith("É") ? "d'" : "de "}${name} pour 2027 sur 16 thèmes, avec leurs sources.`
    );
    expect(text.length).toBeLessThanOrEqual(155);
    expect(text).toContain("Comparez avec les autres candidats.");
  });
  it("formats counts in French and handles one theme", () => {
    const text = candidateDescription("A", {
      measureCount: 1534,
      themesCoveredCount: 1,
      topThemes: ["RETRAITES"],
      ...candidacy,
    });
    expect(text).toContain((1534).toLocaleString("fr-FR"));
    expect(text).toContain("1 thème,");
    expect(text).toContain("Retraites.");
  });
  it("keeps whole theme labels and a bounded description even for long names", () => {
    const text = candidateDescription("Un nom particulièrement long ".repeat(10), {
      measureCount: 10,
      themesCoveredCount: 3,
      topThemes: ["RETRAITES"],
      ...candidacy,
    });
    expect(text.length).toBeLessThanOrEqual(155);
    expect(text).toMatch(/…$/);
  });

  it("dit d'abord qui est la personne quand aucune mesure n'est publiée", () => {
    expect(
      candidateDescription("Éric Test", {
        measureCount: 0,
        themesCoveredCount: 0,
        topThemes: [],
        ...candidacy,
        currentRole: "maire de Testville",
      })
    ).toBe(
      "Maire de Testville. Candidature annoncée d'Éric Test à la présidentielle 2027. Source de l'annonce et suivi du programme sur sa fiche."
    );
  });

  it("élide devant une voyelle", () => {
    expect(
      candidateDescription("Éric Test", {
        measureCount: 0,
        themesCoveredCount: 0,
        topThemes: [],
        ...candidacy,
      })
    ).toBe(
      "Candidature annoncée d'Éric Test à la présidentielle 2027. Source de l'annonce et suivi du programme sur sa fiche."
    );
  });

  it("ne promet aucune mesure sans mesure publiée, et ne dit rien du programme d'un retrait", () => {
    expect(
      candidateDescription("Personne Test", {
        measureCount: 0,
        themesCoveredCount: 0,
        topThemes: [],
        ...candidacy,
        programmeIdentified: true,
      })
    ).toBe(
      "Candidature annoncée de Personne Test à la présidentielle 2027. Programme repéré, en cours de traitement."
    );
    expect(
      candidateDescription("Personne Test", {
        measureCount: 0,
        themesCoveredCount: 0,
        topThemes: [],
        ...candidacy,
        status: "RETIRE",
        partyLabel: "PT",
      })
    ).toBe("Candidature retirée de Personne Test (PT) à la présidentielle 2027.");
  });
});

describe("candidateTitle", () => {
  it.each([
    [
      { status: "DECLARE", hasProgramme: true, measureCount: 1533 },
      "A : 1 533 mesures de son programme 2027",
    ],
    [
      { status: "DECLARE", hasProgramme: true, measureCount: 10 },
      "A : 10 mesures de son programme 2027",
    ],
    [
      { status: "DECLARE", hasProgramme: true, measureCount: 9 },
      "A : programme pour la présidentielle 2027",
    ],
    [
      { status: "DECLARE", hasProgramme: false, measureCount: 0 },
      "A : candidature annoncée à la présidentielle 2027",
    ],
    [
      { status: "PRESSENTI", hasProgramme: false, measureCount: 0 },
      "A : candidature pressentie à la présidentielle 2027",
    ],
    [
      { status: "RETIRE", hasProgramme: true, measureCount: 114 },
      "A : candidature retirée à la présidentielle 2027",
    ],
  ] as const)("%o", (fiche, expected) => {
    expect(candidateTitle("A", fiche).replace(/\u202f/g, " ")).toBe(expected);
  });
});
