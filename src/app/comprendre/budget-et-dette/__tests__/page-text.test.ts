import { describe, expect, it } from "vitest";
import type { BudgetData, BudgetDecision } from "@/lib/data/budget";
import type { DossierStatus } from "@/generated/prisma";
import { adoptedWithoutVoteOn, budgetFaq, pageDescription, pageTitle } from "../page-text";

const QUESTION = "Le budget 2031 a-t-il été adopté ?";

function decision(over: Partial<BudgetDecision>): BudgetDecision {
  return {
    id: "x",
    slug: "x",
    title: "t",
    texte: "PLF",
    etape: "ENSEMBLE",
    chamber: "AN",
    votingDate: new Date("2030-12-16T12:00:00Z"),
    result: "ADOPTED",
    votesFor: 300,
    votesAgainst: 200,
    votesAbstain: 0,
    sourceUrl: null,
    ...over,
  };
}

function data(status: DossierStatus | null, decisions: BudgetDecision[]): BudgetData {
  const dossier = status ? { slug: "plf", title: "PLF 2031", status } : null;
  return {
    year: 2031,
    textes: [
      { texte: "PLF", dossier, decisions },
      { texte: "PLFSS", dossier: null, decisions: [] },
    ],
    total: decisions.length,
  };
}

function answer(d: BudgetData): string | undefined {
  const faq = budgetFaq(d, []);
  return faq.find((q) => q.question === QUESTION)?.answer;
}

describe("budgetFaq, question sur l'adoption", () => {
  it("vient en tête, avec l'année des données", () => {
    expect(budgetFaq(data("ADOPTE", []), [])[0]?.question).toBe(QUESTION);
  });

  it("dit le texte adopté quand le dossier est adopté", () => {
    expect(answer(data("ADOPTE", [decision({})]))).toBe(
      "Budget de l'État 2031 : adopté définitivement."
    );
  });

  it("dit le texte adopté par le Parlement quand le Conseil constitutionnel est saisi", () => {
    expect(answer(data("CONSEIL_CONSTITUTIONNEL", []))).toMatch(
      /adopté par le Parlement, en attente de la décision du Conseil constitutionnel/
    );
  });

  it("donne la dernière étape sans affirmer la non-adoption quand le statut ne tranche pas", () => {
    const text = answer(
      data("EN_COURS", [
        decision({ etape: "PARTIE_1" }),
        decision({ etape: "CENSURE_49_3", result: "REJECTED", votesFor: 271, votesAgainst: 0 }),
      ])
    );
    expect(text).toMatch(/^Budget de l'État 2031 : dernière étape enregistrée, motion de censure/);
    // EN_COURS survives a definitive reading: the answer must not assert non-adoption.
    expect(text).not.toMatch(/pas encore adopté/);
    expect(text).toMatch(
      /motion de censure \(49\.3\), Assemblée nationale, .*2030, motion rejetée \(271 voix pour\)\./
    );
    expect(text).not.toMatch(/0 contre/);
  });

  it("n'est pas posée quand la base ne contient rien sur le budget de l'année", () => {
    expect(answer(data(null, []))).toBeUndefined();
  });
});

// Shapes of 2026-12-16 and 2026-12-18, moved to the test year: the Sénat adopts a question
// préalable in new reading, the Government engages its responsibility on the definitive reading,
// two censure motions are rejected. The dossier stays EN_COURS until promulgation.
describe("texte considéré comme adopté après un 49.3 en lecture définitive", () => {
  const DEFINITIVE =
    "Engagement de la responsabilité du Gouvernement sur le vote en lecture définitive du projet de loi de finances pour 2031";
  const PART =
    "Engagement de la responsabilité du Gouvernement sur la seconde partie du projet de loi de finances pour 2031";
  const day = new Date("2030-12-18T12:00:00Z");
  const motion = (over: Partial<BudgetDecision> = {}) =>
    decision({
      etape: "CENSURE_49_3",
      result: "REJECTED",
      votesFor: 252,
      votesAgainst: 0,
      votingDate: day,
      engagementTitle: DEFINITIVE,
      ...over,
    });
  const senat = decision({
    etape: "MOTION",
    chamber: "SENAT",
    result: "ADOPTED",
    votesFor: 185,
    votesAgainst: 54,
    title:
      "sur la motion n° I-10, tendant à opposer la question préalable au projet de loi de finances pour 2031 (nouvelle lecture)",
  });
  const both = (plf: BudgetDecision[], plfss: BudgetDecision[]): BudgetData => ({
    year: 2031,
    textes: [
      {
        texte: "PLF",
        dossier: { slug: "plf", title: "PLF 2031", status: "EN_COURS" },
        decisions: plf,
      },
      { texte: "PLFSS", dossier: null, decisions: plfss },
    ],
    total: plf.length + plfss.length,
  });
  const PLFSS_DEFINITIVE = DEFINITIVE.replace(
    "de finances",
    "de financement de la sécurité sociale"
  );
  const plfssMotion = motion({ texte: "PLFSS", engagementTitle: PLFSS_DEFINITIVE });

  it("répond que le texte est adopté, sans vote, à la date du rejet des motions", () => {
    const text = answer(data("EN_COURS", [senat, motion(), motion({ id: "y", votesFor: 60 })]));
    expect(text).toMatch(
      /^Budget de l'État 2031 : considéré comme adopté définitivement le 18 décembre 2030, sans vote de l'Assemblée nationale \(article 49\.3 de la Constitution\), après le rejet des 2 motions de censure\./
    );
    // No referral is in the base: the Conseil constitutionnel is a possible step, not a fact.
    expect(text).toMatch(/s'il est saisi/);
    expect(text).not.toMatch(/en attente de la décision/);
  });

  it("ne conclut rien d'un 49.3 sur une partie du texte", () => {
    const text = answer(data("EN_COURS", [motion({ engagementTitle: PART })]));
    expect(text).toMatch(/dernière étape enregistrée/);
    expect(text).not.toMatch(/adopté définitivement/);
  });

  it("ne conclut rien quand l'engagement de la motion n'est pas en base", () => {
    expect(answer(data("EN_COURS", [motion({ engagementTitle: null })]))).not.toMatch(
      /adopté définitivement/
    );
  });

  it("ne conclut rien quand une motion de cet engagement est adoptée", () => {
    const d = data("EN_COURS", [motion({ result: "ADOPTED", votesFor: 300 }), motion({ id: "y" })]);
    expect(adoptedWithoutVoteOn(d.textes[0]!, 2031)).toBeNull();
  });

  it("ne conclut rien d'un engagement qui nomme un autre texte ou une autre année", () => {
    const other = data("EN_COURS", [motion({ engagementTitle: PLFSS_DEFINITIVE })]);
    expect(adoptedWithoutVoteOn(other.textes[0]!, 2031)).toBeNull();
    const d = data("EN_COURS", [motion()]);
    expect(adoptedWithoutVoteOn(d.textes[0]!, 2032)).toBeNull();
  });

  it("n'écrit « adopté » dans le titre et la description que si les deux textes le sont", () => {
    const one = both([motion()], [decision({ texte: "PLFSS" })]);
    expect(pageTitle(one)).toBe("Budget 2031 : qui a voté quoi, et où en est la dette publique");
    expect(pageDescription(one)).toMatch(/^Qui a voté quoi/);

    const two = both([motion()], [plfssMotion]);
    expect(pageTitle(two)).toBe(
      "Budget 2031 adopté : qui a voté quoi, et où en est la dette publique"
    );
    expect(pageDescription(two)).toMatch(
      /^Le budget 2031 est considéré comme adopté depuis le 18 décembre 2030, sans vote de l'Assemblée nationale \(49\.3\)\. Qui a voté quoi/
    );
  });

  it("ne rappelle plus qu'un vote ne vaut pas adoption quand les deux textes sont adoptés", () => {
    const où = (d: BudgetData) =>
      budgetFaq(d, []).find((q) => q.question === "Où en est le vote du budget 2031 ?")?.answer;
    expect(où(both([motion()], [plfssMotion]))).toMatch(/Ce rejet vaut adoption définitive/);
    expect(où(both([motion()], [plfssMotion]))).not.toMatch(/ne vaut pas adoption définitive/);
    expect(où(both([motion()], [decision({ texte: "PLFSS" })]))).toMatch(
      /ne vaut pas adoption définitive\.$/
    );
  });

  it("dit le texte rejeté quand le Sénat adopte une question préalable", () => {
    const text = answer(data("EN_COURS", [senat]));
    expect(text).toMatch(
      /motion de procédure, Sénat, .*, motion adoptée, texte rejeté par le Sénat \(185 pour, 54 contre\)\./
    );
    expect(text).not.toMatch(/, adopté \(/);
  });
});
