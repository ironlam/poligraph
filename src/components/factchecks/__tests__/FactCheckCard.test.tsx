import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { FactCheckCard } from "@/components/factchecks/FactCheckCard";

const base = {
  slug: "2026-04-13-salaire",
  claimText: "À peine élu maire de Paris, il a augmenté son salaire de 25 %",
  claimant: "Sarah Knafo",
  verdictRating: "FALSE" as const,
  source: "TF1 Info",
  publishedAt: new Date("2026-04-13T10:00:00Z"),
  mentions: [
    { isClaimant: true, politician: { slug: "sarah-knafo", fullName: "Sarah Knafo" } },
    { isClaimant: false, politician: { slug: "emmanuel-gregoire", fullName: "Emmanuel Grégoire" } },
  ],
};

describe("FactCheckCard", () => {
  it("fait de la citation le lien vers la fiche", () => {
    render(<FactCheckCard {...base} />);
    expect(screen.getByRole("link", { name: /augmenté son salaire/ })).toHaveAttribute(
      "href",
      "/factchecks/2026-04-13-salaire"
    );
  });

  it("attribue le verdict à la rédaction et lie l'auteur à ses vérifications", () => {
    render(<FactCheckCard {...base} />);
    expect(screen.getByRole("link", { name: "Sarah Knafo" })).toHaveAttribute(
      "href",
      "/factchecks/politique/sarah-knafo"
    );
    expect(screen.getByText(/TF1 Info, 13 avril 2026/)).toBeInTheDocument();
    expect(screen.getByText("Faux")).toBeInTheDocument();
  });

  it("ne présente jamais une personne mentionnée comme l'auteur", () => {
    render(<FactCheckCard {...base} claimant={null} mentions={[base.mentions[1]!]} />);
    const cited = screen.getByRole("link", { name: "Emmanuel Grégoire" });
    expect(cited.closest("p")?.textContent).toMatch(/^Personne mentionnée : Emmanuel Grégoire$/);
    expect(cited).toHaveAttribute("href", "/factchecks/politique/emmanuel-gregoire");
  });

  it("garde un lien vers chaque personne mentionnée, trois au plus", () => {
    const mentions = [
      base.mentions[0]!,
      ...["a", "b", "c", "d", "e"].map((x) => ({
        isClaimant: false,
        politician: { slug: `p-${x}`, fullName: `Personne ${x.toUpperCase()}` },
      })),
    ];
    render(<FactCheckCard {...base} mentions={mentions} />);
    expect(screen.getAllByRole("link", { name: /^Personne/ })).toHaveLength(3);
    expect(screen.getByText(/et 2 autres/)).toBeInTheDocument();
  });

  // Copilot review of #1584: the second author used to vanish from the card.
  it("lie chaque auteur quand la déclaration en a plusieurs", () => {
    render(
      <FactCheckCard
        {...base}
        claimant="Sarah Knafo et Éric Zemmour"
        mentions={[
          base.mentions[0]!,
          { isClaimant: true, politician: { slug: "eric-zemmour", fullName: "Éric Zemmour" } },
        ]}
      />
    );
    expect(screen.getByRole("link", { name: "Sarah Knafo" })).toHaveAttribute(
      "href",
      "/factchecks/politique/sarah-knafo"
    );
    expect(screen.getByRole("link", { name: "Éric Zemmour" })).toHaveAttribute(
      "href",
      "/factchecks/politique/eric-zemmour"
    );
    expect(screen.queryByRole("link", { name: /Knafo et/ })).toBeNull();
  });

  it("indique le rôle de la personne filtrée", () => {
    render(<FactCheckCard {...base} highlightedSlug="emmanuel-gregoire" />);
    expect(screen.getByText("Mentionné")).toBeInTheDocument();
  });
});
