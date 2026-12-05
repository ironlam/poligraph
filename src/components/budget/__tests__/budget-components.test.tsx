import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { BudgetCallout } from "@/components/budget/BudgetCallout";
import { PoliticianBudgetVotes } from "@/components/budget/PoliticianBudgetVotes";
import type { BudgetDecision } from "@/lib/data/budget";

const decision: BudgetDecision = {
  id: "s1",
  slug: "2026-11-04-premiere-partie-plf-2027",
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
};

describe("BudgetCallout", () => {
  it("situe le vote dans le budget et mène à la page, avec une cible de 44 px", () => {
    render(<BudgetCallout kind={{ texte: "PLF", year: 2027, etape: "PARTIE_1" }} />);
    expect(
      screen.getByText("Budget de l'État 2027 : première partie : les recettes")
    ).toBeInTheDocument();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/comprendre/budget-et-dette");
    expect(link).toHaveClass("min-h-11");
  });
});

describe("PoliticianBudgetVotes", () => {
  it("ne rend rien quand aucun vote ne s'applique", () => {
    const { container } = render(<PoliticianBudgetVotes fullName="A B" year={2027} votes={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("affiche la position enregistrée, ou son absence, sans la qualifier", () => {
    render(
      <PoliticianBudgetVotes
        fullName="A B"
        year={2027}
        votes={[
          { decision, position: "CONTRE" },
          { decision: { ...decision, id: "s2", slug: "s2" }, position: null },
        ]}
      />
    );
    expect(screen.getByRole("heading", { name: "Ses votes sur le budget 2027" })).toBeVisible();
    expect(screen.getByText("Contre")).toBeInTheDocument();
    expect(screen.getByText("Pas de vote enregistré")).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "Le scrutin et le vote de chaque élu" })[0]
    ).toHaveAttribute("href", "/parlement/votes/2026-11-04-premiere-partie-plf-2027");
  });
});
