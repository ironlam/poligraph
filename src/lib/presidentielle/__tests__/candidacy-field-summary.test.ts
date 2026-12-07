import { describe, expect, it } from "vitest";
import {
  candidacyFieldDescription,
  candidacyFieldFaq,
  candidacyFieldLead,
  candidacyFieldTitle,
  presidentialHubCopy,
  summarizeCandidacyField,
  type SummarizableCandidacy,
} from "../candidacy-field-summary";

const field: SummarizableCandidacy[] = [
  { candidateName: "Alix Dupont", status: "DECLARE", recordedAt: new Date("2026-09-01") },
  // Before the official list: no OFFICIAL in the field (one would switch every text, see below).
  { candidateName: "Bea Martin", status: "DECLARE", recordedAt: new Date("2026-09-02") },
  {
    candidateName: "Cyril Petit",
    status: "PRESSENTI",
    recordedAt: new Date("2026-10-01"),
  },
  {
    candidateName: "Dana Roux",
    status: "RETIRE",
    recordedAt: new Date("2026-08-01"),
    statusChangedAt: new Date("2026-11-21T12:00:00Z"),
  },
  {
    candidateName: "Eli Blanc",
    status: "ENVISAGE",
    lastMeasurePublishedAt: new Date("2026-11-03"),
  },
];

describe("summarizeCandidacyField", () => {
  it("compte les candidatures annoncées, pressenties et retirées, sans les hypothèses de presse", () => {
    const summary = summarizeCandidacyField(field);

    expect(summary.announced).toEqual(["Alix Dupont", "Bea Martin"]);
    expect(summary.expected).toEqual(["Cyril Petit"]);
    expect(summary.withdrawnCount).toBe(1);
  });

  it("date la liste de son dernier changement, pas du rendu", () => {
    expect(summarizeCandidacyField(field).lastUpdatedAt).toEqual(new Date("2026-11-21T12:00:00Z"));
    expect(summarizeCandidacyField([]).lastUpdatedAt).toBeNull();
  });
});

describe("textes de l'annuaire", () => {
  const summary = summarizeCandidacyField(field);

  it("met le nombre dans un title de 60 caractères au plus", () => {
    const title = candidacyFieldTitle(summary);

    expect(title).toBe("Candidats présidentielle 2027 : 2 déclarés (liste à jour)");
    expect(title!.length).toBeLessThanOrEqual(60);
    const many = summarizeCandidacyField(
      Array.from({ length: 132 }, (_, i) => ({
        candidateName: `C${i}`,
        status: "DECLARE" as const,
      }))
    );
    expect(candidacyFieldTitle(many)!.length).toBeLessThanOrEqual(60);
  });

  it("accorde le singulier", () => {
    const one = summarizeCandidacyField([{ candidateName: "Alix Dupont", status: "DECLARE" }]);

    expect(candidacyFieldTitle(one)).toBe(
      "Candidats présidentielle 2027 : 1 déclaré (liste à jour)"
    );
    expect(candidacyFieldLead(one)).toBe(
      "1 personnalité a annoncé sa candidature à la présidentielle 2027."
    );
  });

  it("ouvre la description sur la date et le nombre", () => {
    expect(candidacyFieldDescription(summary)).toBe(
      "Au 21 novembre 2026, 2 personnalités ont annoncé leur candidature à la présidentielle 2027, 1 autre est pressentie. Pour chacune : la source du statut, le parti et, quand il est publié, le programme."
    );
  });

  it("résume les pressentis et les retraits sous le titre", () => {
    expect(candidacyFieldLead(summary)).toBe(
      "2 personnalités ont annoncé leur candidature à la présidentielle 2027. 1 autre est pressentie et 1 candidature a été retirée ou écartée."
    );
  });

  it("répond par les noms à « qui est candidat »", () => {
    const who = candidacyFieldFaq(summary)[1]!;

    expect(who.answer).toContain("Alix Dupont, Bea Martin");
    expect(who.answer).toContain("Est pressentie : Cyril Petit.");
    expect(who.answer).not.toContain("Dana Roux");
  });

  it("ne produit ni title, ni phrase, ni FAQ pour un annuaire sans candidature annoncée", () => {
    const empty = summarizeCandidacyField([{ candidateName: "X", status: "PRESSENTI" }]);

    expect(candidacyFieldTitle(empty)).toBeNull();
    expect(candidacyFieldDescription(empty)).toBeNull();
    expect(candidacyFieldLead(empty)).toBeNull();
    expect(candidacyFieldFaq(empty)).toEqual([]);
  });

  it("n'écrit aucun tiret long", () => {
    const texts = [
      candidacyFieldTitle(summary),
      candidacyFieldDescription(summary),
      candidacyFieldLead(summary),
      ...candidacyFieldFaq(summary).flatMap((e) => [e.question, e.answer]),
    ].join(" ");

    expect(texts).not.toMatch(/[–—]/);
  });
});

describe("textes de l'annuaire, liste officielle publiée", () => {
  const officialField: SummarizableCandidacy[] = [
    { candidateName: "Alix Dupont", status: "OFFICIAL" },
    { candidateName: "Bea Martin", status: "DECLARE" },
    { candidateName: "Cyril Petit", status: "PRESSENTI" },
    { candidateName: "Dana Roux", status: "RETIRE" },
    { candidateName: "Eli Blanc", status: "OFFICIAL" },
  ];
  const summary = summarizeCandidacyField(officialField);

  it("isole les candidats officiels, qui restent comptés parmi les candidatures annoncées", () => {
    expect(summary.official).toEqual(["Alix Dupont", "Eli Blanc"]);
    expect(summary.announced).toEqual(["Alix Dupont", "Bea Martin", "Eli Blanc"]);
  });

  it("compte les candidats officiels dans un title de 60 caractères au plus", () => {
    expect(candidacyFieldTitle(summary)).toBe(
      "Candidats présidentielle 2027 : 2 candidats officiels"
    );
    const many = summarizeCandidacyField(
      Array.from({ length: 16 }, (_, i) => ({
        candidateName: `C${i}`,
        status: "OFFICIAL" as const,
      }))
    );
    expect(candidacyFieldTitle(many)!.length).toBeLessThanOrEqual(60);
  });

  it("nomme le Conseil constitutionnel et sépare les candidatures non retenues", () => {
    expect(candidacyFieldDescription(summary)).toBe(
      "2 candidats figurent sur la liste officielle de la présidentielle 2027, arrêtée par le Conseil constitutionnel. Pour chacun : la source, le parti et, quand il est publié, le programme."
    );
    expect(candidacyFieldLead(summary)).toBe(
      "2 candidats figurent sur la liste officielle arrêtée par le Conseil constitutionnel. 2 autres candidatures annoncées n'y figurent pas."
    );
  });

  it("répond par la liste officielle, puis par les candidatures qu'elle n'a pas retenues", () => {
    const faq = candidacyFieldFaq(summary);

    expect(faq.map((entry) => entry.question)).toEqual([
      "Combien de candidats à la présidentielle 2027 ?",
      "Qui est candidat à la présidentielle 2027 ?",
    ]);
    expect(faq[1]!.answer).toBe(
      "Figurent sur la liste officielle, par ordre alphabétique : Alix Dupont, Eli Blanc. Avaient annoncé leur candidature sans figurer sur cette liste : Bea Martin, Dana Roux."
    );
  });

  it("compte et nomme aussi les candidatures passées en RETIRE, dans l'ordre du champ", () => {
    const recorded = summarizeCandidacyField([
      { candidateName: "Alix Dupont", status: "OFFICIAL" },
      { candidateName: "Bea Martin", status: "RETIRE" },
      { candidateName: "Cyril Petit", status: "DECLARE" },
      { candidateName: "Dana Roux", status: "RETIRE" },
    ]);

    expect(candidacyFieldLead(recorded)).toBe(
      "1 candidat figure sur la liste officielle arrêtée par le Conseil constitutionnel. 3 autres candidatures annoncées n'y figurent pas."
    );
    expect(candidacyFieldFaq(recorded)[1]!.answer).toBe(
      "Figure sur la liste officielle, par ordre alphabétique : Alix Dupont. Avaient annoncé leur candidature sans figurer sur cette liste : Bea Martin, Cyril Petit, Dana Roux."
    );
  });

  it("n'écrit aucun tiret long", () => {
    const texts = [
      candidacyFieldTitle(summary),
      candidacyFieldDescription(summary),
      candidacyFieldLead(summary),
      ...candidacyFieldFaq(summary).flatMap((e) => [e.question, e.answer]),
      ...Object.values(presidentialHubCopy(12)),
    ].join(" ");

    expect(texts).not.toMatch(/[–—]/);
  });
});

describe("presidentialHubCopy", () => {
  it("parle des programmes tant que la liste officielle n'est pas publiée", () => {
    expect(presidentialHubCopy(0).title).toBe(
      "Programmes présidentielle 2027 : comparer les mesures"
    );
  });

  it("bascule sur les candidats officiels dès le premier, dans un title de 60 caractères au plus", () => {
    const copy = presidentialHubCopy(12);

    expect(copy.title).toBe("Présidentielle 2027 : programmes des 12 candidats officiels");
    expect(copy.title.length).toBeLessThanOrEqual(60);
    expect(copy.description).toContain("12 candidats retenus par le Conseil constitutionnel");
    expect(presidentialHubCopy(1).title).toBe(
      "Présidentielle 2027 : programme du candidat officiel"
    );
  });
});
