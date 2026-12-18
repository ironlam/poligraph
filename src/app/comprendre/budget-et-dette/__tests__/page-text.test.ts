import { describe, expect, it } from "vitest";
import type { BudgetData, BudgetDecision } from "@/lib/data/budget";
import type { DossierStatus } from "@/generated/prisma";
import { budgetFaq } from "../page-text";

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
