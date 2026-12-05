import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const DECISION_FIXTURE = vi.hoisted(() => ({
  id: "s1",
  slug: "premiere-partie-plf-2027",
  title: "la première partie du projet de loi de finances pour 2027 (première lecture).",
  texte: "PLF" as const,
  etape: "PARTIE_1" as const,
  chamber: "AN" as const,
  votingDate: new Date("2026-11-04T00:00:00Z"),
  result: "REJECTED" as const,
  votesFor: 0,
  votesAgainst: 458,
  votesAbstain: 2,
  sourceUrl: null,
}));

vi.mock("@/lib/data/budget-candidates", () => ({
  getBudgetCandidates: async () => [
    {
      candidacyId: "c1",
      name: "Anne Durand",
      slug: "anne-durand",
      partyLabel: "PX",
      measureCount: 12,
      votes: [{ decision: DECISION_FIXTURE, position: "CONTRE" }],
    },
    {
      candidacyId: "c2",
      name: "Paul Bernard",
      slug: "paul-bernard",
      partyLabel: null,
      measureCount: 4,
      votes: [],
    },
  ],
}));

vi.mock("@/lib/data/factcheck-theme", () => ({
  getThemeFactChecks: async () => ({
    total: 99,
    items: [
      {
        slug: "fc-dette",
        claimText: "La dette a doublé en dix ans",
        claimant: "Anne Durand",
        verdictRating: "FALSE",
        source: "AFP Factuel",
        publishedAt: new Date("2026-11-20T00:00:00Z"),
        mentions: [],
      },
    ],
  }),
}));

vi.mock("@/lib/data/budget", () => ({
  latestBudgetDecisionDate: () => new Date("2026-11-04T00:00:00Z"),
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
    expect(meta.title).toBe("Budget 2027 : qui a voté quoi, et où en est la dette publique");
    expect(pageDescription({ year: 2027, total: 3, textes: [] })).toMatch(
      /^Qui a voté quoi sur le budget 2027 : 3 votes structurants/
    );
    expect(pageDescription({ year: 2027, total: 0, textes: [] })).toContain(
      "Les votes du budget 2027"
    );
  });

  it("montre le vote des candidats qui siègent, leurs mesures, sans vote prêté aux autres", async () => {
    render(await Page());
    expect(
      screen.getByRole("heading", {
        name: "Présidentielle 2027 : les candidats et le budget 2027",
      })
    ).toBeVisible();
    const fiches = screen.getAllByRole("link", { name: /Anne Durand/ });
    expect(fiches.map((l) => l.getAttribute("href"))).toEqual([
      "/elections/presidentielle-2027/candidats/anne-durand#votes-budget",
      "/elections/presidentielle-2027/candidats/anne-durand",
    ]);
    expect(screen.getAllByRole("link", { name: /Paul Bernard/ })).toHaveLength(1);
    expect(screen.getByText("4 mesures publiées")).toBeInTheDocument();
    expect(screen.getByText(/ne dit rien de l'ampleur ni de la qualité/)).toBeInTheDocument();
  });

  it("liste les fact-checks du thème avec la réserve sur ce qu'ils mesurent", async () => {
    render(await Page());
    expect(screen.getByRole("link", { name: /La dette a doublé en dix ans/ })).toHaveAttribute(
      "href",
      "/factchecks/fc-dette"
    );
    expect(screen.getByText(/^99 déclarations classées/)).toBeInTheDocument();
    expect(screen.getByText(/ne mesure pas la fiabilité/)).toBeInTheDocument();
  });

  it("répond aux questions sur la page et dans les données structurées, avec les mêmes mots", async () => {
    const { container } = render(await Page());
    const question = "Quel est le montant de la dette publique de la France ?";
    expect(screen.getByText(question)).toBeVisible();
    const faq = [...container.querySelectorAll('script[type="application/ld+json"]')]
      .map((s) => JSON.parse(s.textContent ?? "{}"))
      .find((j) => j["@type"] === "FAQPage");
    const entry = faq.mainEntity.find((q: { name: string }) => q.name === question);
    expect(entry.acceptedAnswer.text).toContain("3 595,5 Md€");
    expect(container.querySelector("dl")?.textContent).toContain(entry.acceptedAnswer.text);
    expect(faq.mainEntity.map((q: { name: string }) => q.name)).toContain(
      "Quels candidats à la présidentielle 2027 ont pu voter sur le budget 2027 ?"
    );
    expect(screen.getByRole("link", { name: "Tous les mots du Parlement" })).toHaveAttribute(
      "href",
      "/parlement/glossaire"
    );
  });

  it("nomme le déficit et la dette dans la réponse qui les distingue", async () => {
    const { container } = render(await Page());
    const faq = [...container.querySelectorAll('script[type="application/ld+json"]')]
      .map((s) => JSON.parse(s.textContent ?? "{}"))
      .find((j) => j["@type"] === "FAQPage");
    const entry = faq.mainEntity.find(
      (q: { name: string }) => q.name === "Quelle est la différence entre la dette et le déficit ?"
    );
    expect(entry.acceptedAnswer.text).toMatch(/^Le déficit public : écart entre/);
    expect(entry.acceptedAnswer.text).toContain("La dette publique : total de ce que");
  });
});
