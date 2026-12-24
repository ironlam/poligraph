import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const getComparison = vi.fn();
vi.mock("@/lib/data/presidential-comparison", () => ({
  getPresidentialComparison: (...args: unknown[]) => getComparison(...args),
}));

describe("comparaison présidentielle", () => {
  it("présente les mesures côte à côte et qualifie une absence", async () => {
    getComparison.mockResolvedValue({
      candidateOptions: [
        { candidacyId: "c1", name: "Alice Martin", slug: "alice-martin", partyLabel: "A" },
        { candidacyId: "c2", name: "Bruno Zola", slug: "bruno-zola", partyLabel: "B" },
      ],
      themes: [{ code: "SANTE", slug: "sante", label: "Santé" }],
      subjects: [],
      selectedTheme: { code: "SANTE", slug: "sante", label: "Santé" },
      selectedSubject: null,
      selectedCandidates: [
        {
          candidacyId: "c1",
          name: "Alice Martin",
          slug: "alice-martin",
          partyLabel: "A",
          accentColor: null,
          totalMeasures: 1,
          page: 1,
          totalPages: 1,
          measures: [
            {
              id: "m1",
              slug: "ouvrir-un-centre",
              text: "Ouvrir un centre de santé.",
              sourceUrl: "https://example.org/source",
              sourceKind: "PROGRAMME_CANDIDAT",
              sourcePublishedAt: new Date("2026-03-12T00:00:00Z"),
              subtopics: [{ slug: "acces-aux-soins", label: "Accès aux soins" }],
              precision: "CHIFFREE",
              qualifications: [{ id: "q1", label: "Financement précisé" }],
              withdrawal: null,
            },
          ],
        },
        {
          candidacyId: "c2",
          name: "Bruno Zola",
          slug: "bruno-zola",
          partyLabel: "B",
          accentColor: null,
          totalMeasures: 0,
          page: 1,
          totalPages: 1,
          measures: [],
        },
      ],
      lastReviewedAt: new Date("2026-08-29T00:00:00Z"),
    });

    const { default: Page } = await import("./selection/page");
    render(
      await Page({
        searchParams: Promise.resolve({ candidat: ["alice-martin", "bruno-zola"], theme: "sante" }),
      })
    );

    expect(screen.getByRole("heading", { name: "Santé", level: 2 })).toBeInTheDocument();
    expect(screen.getByText("Ouvrir un centre de santé.")).toBeInTheDocument();
    expect(screen.queryByText("Objectif quantifié")).not.toBeInTheDocument();
    expect(screen.getByText("Financement précisé")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Accès aux soins" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/recherche?sous-theme=acces-aux-soins"
    );
    expect(screen.getByText(/Poligraph n'a pas encore trouvé ou traité/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir la mesure" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/mesures/ouvrir-un-centre"
    );
    expect(
      screen.getByRole("link", { name: /^Programme de candidature, 12 mars 2026, source/ })
    ).toHaveAttribute("href", "https://example.org/source");
    // Une comparaison par thème reste modifiable sans quitter le thème.
    const subject = screen.getByRole("combobox", { name: "Sujet" });
    expect(subject).not.toBeRequired();
    expect(subject).toHaveDisplayValue("Toutes les mesures du thème Santé");
    expect(document.querySelector('input[type="hidden"][name="theme"]')).toHaveValue("sante");
  });

  it("compare sur un sujet : même règle pour tous, absence dite, sans répéter le thème", async () => {
    const subject = {
      slug: "retraites",
      label: "Retraites",
      theme: "RETRAITES",
      themeLabel: "Retraites",
    };
    const candidate = (id: string, name: string, slug: string) => ({
      candidacyId: id,
      name,
      slug,
      partyLabel: null,
      accentColor: null,
      page: 1,
      totalPages: 1,
    });
    getComparison.mockResolvedValue({
      candidateOptions: [
        { candidacyId: "c1", name: "Alice Martin", slug: "alice-martin", partyLabel: "A" },
        { candidacyId: "c2", name: "Bruno Zola", slug: "bruno-zola", partyLabel: null },
      ],
      themes: [{ code: "RETRAITES", slug: "retraites", label: "Retraites" }],
      subjects: [
        subject,
        { slug: "age", label: "Âge de départ", theme: "RETRAITES", themeLabel: "Retraites" },
      ],
      selectedTheme: null,
      selectedSubject: subject,
      selectedCandidates: [
        {
          ...candidate("c1", "Alice Martin", "alice-martin"),
          totalMeasures: 12,
          measures: [
            {
              id: "m1",
              slug: "abroger-la-reforme",
              text: "Abroger la réforme.",
              sourceUrl: "https://example.org/programme",
              sourceKind: null,
              sourcePublishedAt: null,
              subtopics: [{ slug: "retraites", label: "Retraites" }],
              precision: null,
              qualifications: [],
              withdrawal: null,
            },
          ],
        },
        { ...candidate("c2", "Bruno Zola", "bruno-zola"), totalMeasures: 0, measures: [] },
      ],
      lastReviewedAt: null,
    });

    const { default: Page } = await import("./selection/page");
    render(
      await Page({
        searchParams: Promise.resolve({
          candidat: ["alice-martin", "bruno-zola", "c", "d"],
          sujet: "retraites",
        }),
      })
    );

    expect(getComparison).toHaveBeenLastCalledWith(
      expect.objectContaining({ subjectSlug: "retraites" })
    );
    // « Retraites » est à la fois le thème et le sujet : il ne s'affiche qu'une fois en titre.
    expect(screen.getByRole("heading", { name: "Retraites", level: 2 })).toBeInTheDocument();
    expect(screen.queryByText("Thématique")).not.toBeInTheDocument();
    expect(screen.getByText("12 mesures sur ce sujet, 1 affichée")).toBeInTheDocument();
    expect(screen.getByText(/mesure publiée sur ce sujet/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Sous-thèmes" })).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voir les 12 mesures de Alice Martin" })
    ).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/recherche?sous-theme=retraites&candidat=alice-martin"
    );
    expect(
      screen.getByRole("link", { name: "Élargir à toutes les mesures du thème Retraites" })
    ).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/comparer?candidat=alice-martin&candidat=bruno-zola&theme=retraites"
    );
    expect(screen.getByRole("checkbox", { name: /Alice Martin/ })).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Sujet" })).toHaveValue("retraites");
    expect(screen.getByRole("combobox", { name: "Sujet" })).toBeRequired();
    expect(document.querySelector('input[name="theme"]')).toBeNull();
    expect(screen.getByRole("group", { name: "Retraites" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("trois candidats au plus");
    expect(screen.getByText(/retenues par la même règle/)).toBeInTheDocument();
  });

  it("reste noindex pour éviter les combinaisons dupliquées", async () => {
    const { metadata } = await import("./page");
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.alternates?.canonical).toBe("/elections/presidentielle-2027/comparer");
  });
});

describe("comparaison présidentielle : page nue statique", () => {
  // The bare page reads no query string, so it stays cached (#1572); selections go through the
  // rewrite to the `selection` route.
  it("rend le formulaire vide sans lire de paramètre", async () => {
    getComparison.mockResolvedValue({
      candidateOptions: [],
      themes: [],
      subjects: [],
      selectedTheme: null,
      selectedSubject: null,
      selectedCandidates: [],
      lastReviewedAt: null,
    });
    const { default: Page } = await import("./page");
    render(await Page());
    expect(getComparison).toHaveBeenLastCalledWith(
      expect.objectContaining({ candidateSlugs: [], themeSlug: undefined })
    );
  });
});
