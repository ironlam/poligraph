import { describe, expect, it } from "vitest";
import {
  buildCensureSummary,
  censureAuthors,
  isCensureTemplateSummary,
  type CensureSummaryInput,
} from "../censure-summary";

// Scrutin n° 10424 of 2026-12-14: 166 for, 574 seats filled. The model had written « aucun député
// n'ayant voté en sa faveur », which was also the page's meta description.
const REJECTED: CensureSummaryInput = {
  title:
    "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par M. Boris Vallaud et 60 députés.",
  votingDate: new Date("2026-12-14T00:00:00Z"),
  result: "REJECTED",
  votesFor: 166,
  memberCounts: [200, 174, 200],
  governmentName: "Gouvernement Sébastien Lecornu II",
};

// Scrutin n° 519 of 2024-12-04: the model had written « l'unanimité complète (331 votes pour,
// 0 contre, 0 abstention) ».
const ADOPTED: CensureSummaryInput = {
  title:
    "la motion de censure déposée en application de l'article 49, alinéa 3, de la Constitution par Mme Mathilde Panot, M. Boris Vallaud, Mme Cyrielle Chatelain, M. André Chassaigne et 181 membres de l'Assemblée.",
  votingDate: new Date("2024-12-04T00:00:00Z"),
  result: "ADOPTED",
  votesFor: 331,
  memberCounts: [574],
  governmentName: "Gouvernement Michel Barnier",
};

describe("buildCensureSummary", () => {
  it("écrit une motion rejetée à partir des chiffres officiels", () => {
    expect(buildCensureSummary(REJECTED)).toBe(
      "Motion de censure rejetée à l'Assemblée nationale le 14 décembre 2026 : 166 voix pour, 288 requises (majorité absolue des 574 députés).\n\n" +
        "Elle a été déposée par M. Boris Vallaud et 60 députés, en réponse à l'engagement de la responsabilité du gouvernement sur un texte (article 49, alinéa 3, de la Constitution). " +
        "Seules les voix favorables à la censure sont décomptées : ce scrutin ne comporte ni vote contre ni abstention. " +
        "Le gouvernement Sébastien Lecornu II reste en fonction."
    );
  });

  it("écrit une motion adoptée et sa conséquence constitutionnelle", () => {
    const summary = buildCensureSummary(ADOPTED);
    expect(summary).toContain(
      "Motion de censure adoptée à l'Assemblée nationale le 4 décembre 2024 : 331 voix pour, 288 requises (majorité absolue des 574 députés)."
    );
    expect(summary).toContain(
      "Le gouvernement Michel Barnier est renversé : le Premier ministre doit remettre sa démission au président de la République (article 50 de la Constitution)."
    );
  });

  it("calcule la majorité sur les sièges pourvus le jour du vote, pas sur 577", () => {
    expect(buildCensureSummary({ ...REJECTED, memberCounts: [577] })).toContain(
      "289 requises (majorité absolue des 577 députés)"
    );
    expect(buildCensureSummary({ ...REJECTED, memberCounts: [575] })).toContain(
      "288 requises (majorité absolue des 575 députés)"
    );
  });

  it("ne donne pas de majorité quand un effectif de groupe manque", () => {
    for (const memberCounts of [[], [200, null]]) {
      const [headline] = buildCensureSummary({ ...REJECTED, memberCounts }).split("\n");
      expect(headline).toBe(
        "Motion de censure rejetée à l'Assemblée nationale le 14 décembre 2026 : 166 voix pour."
      );
    }
  });

  it("n'écrit jamais d'unanimité, de voix contre ni de chiffre d'abstention", () => {
    for (const input of [REJECTED, ADOPTED]) {
      const summary = buildCensureSummary(input);
      expect(summary).not.toMatch(/unanimit|aucun député|voix contre|\b0\b/i);
    }
  });

  it("distingue l'article 49, alinéa 2", () => {
    const summary = buildCensureSummary({
      ...REJECTED,
      title:
        "la motion de censure, déposée en application de l'article 49, alinéa 2, de la Constitution, par Mme Mathilde Panot et 57 députés.",
    });
    expect(summary).toContain(
      "Elle a été déposée par Mme Mathilde Panot et 57 députés, à l'initiative de députés (article 49, alinéa 2, de la Constitution)."
    );
  });

  it("se passe du gouvernement et des signataires quand ils sont inconnus", () => {
    const summary = buildCensureSummary({
      ...REJECTED,
      title: "la motion de censure",
      governmentName: null,
    });
    expect(summary).not.toContain("Elle a été déposée");
    expect(summary).toContain("Le gouvernement reste en fonction.");
  });

  it("tient la première ligne dans une meta description", () => {
    const [headline] = buildCensureSummary({ ...ADOPTED, votesFor: 1331 }).split("\n");
    expect(headline!.length).toBeLessThanOrEqual(160);
  });
});

describe("censureAuthors", () => {
  it.each([
    [REJECTED.title, "M. Boris Vallaud et 60 députés"],
    [
      "la motion de censure, déposée en application de l'article 49, alinéa 2, de la Constitution, par M. Jean-Philippe Tanguy et 59 députés.",
      "M. Jean-Philippe Tanguy et 59 députés",
    ],
    [
      "la motion de censure déposée en application de l'article 49, alinéa 2, de la Constitution par Mme Marine Le Pen et 87 de ses collègues.",
      "Mme Marine Le Pen et 87 de ses collègues",
    ],
  ])("lit les signataires du titre officiel", (title, expected) => {
    expect(censureAuthors(title)).toBe(expected);
  });

  it("rend null sur un titre qui ne suit pas la formule", () => {
    expect(censureAuthors("la motion de censure")).toBeNull();
  });
});

describe("isCensureTemplateSummary", () => {
  it("reconnaît un résumé du gabarit", () => {
    expect(isCensureTemplateSummary(buildCensureSummary(REJECTED))).toBe(true);
    expect(isCensureTemplateSummary(buildCensureSummary(ADOPTED))).toBe(true);
  });

  it("écarte un résumé écrit par le modèle, ou absent", () => {
    expect(
      isCensureTemplateSummary(
        "La motion de censure déposée contre le gouvernement à l'Assemblée nationale a été rejetée, aucun député n'ayant voté en sa faveur."
      )
    ).toBe(false);
    expect(isCensureTemplateSummary(null)).toBe(false);
  });
});
