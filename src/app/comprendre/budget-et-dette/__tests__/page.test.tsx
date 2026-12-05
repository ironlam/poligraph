import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/data/budget", () => ({
  getBudgetData: async (year: number) => ({
    year,
    total: 1,
    textes: [
      {
        texte: "PLF",
        dossier: { slug: "plf-2027", title: "PLF 2027", status: "EN_COURS" },
        decisions: [
          {
            id: "s1",
            slug: "premiere-partie-plf-2027",
            title: "la première partie du projet de loi de finances pour 2027 (première lecture).",
            texte: "PLF",
            etape: "PARTIE_1",
            chamber: "AN",
            votingDate: new Date("2026-11-04T00:00:00Z"),
            result: "REJECTED",
            votesFor: 0,
            votesAgainst: 458,
            votesAbstain: 2,
            sourceUrl: null,
          },
        ],
      },
      { texte: "PLFSS", dossier: null, decisions: [] },
    ],
  }),
}));

import Page, { generateMetadata } from "../page";
import { pageDescription } from "../page-text";

describe("page Budget et dette", () => {
  it("rend les votes, leurs liens et l'absence de vote pour un texte, côté serveur", async () => {
    render(await Page());
    expect(
      screen.getByRole("heading", { level: 1, name: "Budget 2027 et dette publique" })
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Le scrutin et le vote de chaque élu" })
    ).toHaveAttribute("href", "/parlement/votes/premiere-partie-plf-2027");
    expect(
      screen.getByRole("link", { name: "Le dossier législatif et tous ses scrutins" })
    ).toHaveAttribute("href", "/parlement/dossiers/plf-2027");
    expect(screen.getByText(/Aucun vote sur une partie/)).toBeInTheDocument();
    expect(
      screen.getByText("0 pour, 458 contre, 2 abstentions", { exact: false })
    ).toBeInTheDocument();
  });

  it("signale chaque prévision et source chaque chiffre", async () => {
    render(await Page());
    expect(screen.getAllByText("Prévision").length).toBe(4);
    expect(screen.getAllByText("Constaté").length).toBe(2);
    expect(screen.getByRole("link", { name: /^Source : Insee/ })).toHaveAttribute(
      "href",
      "https://www.insee.fr/fr/statistiques/9053525"
    );
    expect(document.body.textContent).not.toMatch(/[—–]/);
  });

  it("se déclare canonique et décrit la page à partir des données", async () => {
    const meta = await generateMetadata();
    expect(meta.alternates?.canonical).toBe("/comprendre/budget-et-dette");
    expect(meta.title).toBe("Budget 2027 et dette publique : les votes et les chiffres");
    expect(pageDescription({ year: 2027, total: 0, textes: [] })).toContain(
      "Les votes du budget 2027"
    );
  });
});
