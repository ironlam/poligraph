import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { HubCandidacy } from "@/lib/data/hub";
import { HubParrainagesEntry, HubPrimaryPaths, HubSecondaryPaths } from "../HubPrimaryPaths";

function candidacy(over: Partial<HubCandidacy> = {}): HubCandidacy {
  return {
    id: "c1",
    candidateName: "Alix Dupont",
    politicianSlug: "alix-dupont",
    photoUrl: null,
    blobPhotoUrl: null,
    status: "DECLARE",
    sourceUrl: "https://example.org/source",
    sourceLabel: "Le Monde",
    partyLabel: "Parti Test",
    partyColor: null,
    partyShortName: null,
    partyLogoUrl: null,
    measureCount: 0,
    themesCoveredCount: 0,
    programmeAbsence: "aucun_programme",
    ...over,
  };
}

describe("HubPrimaryPaths", () => {
  it("présente les quatre parcours structurants au même niveau", () => {
    render(
      <HubPrimaryPaths
        candidacies={[candidacy(), candidacy({ id: "c2", measureCount: 3 })]}
        themeCount={16}
      />
    );

    expect(screen.getByRole("link", { name: /Voir les candidats/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/candidats"
    );
    expect(screen.getByRole("link", { name: /Explorer les thèmes/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/themes"
    );
    expect(screen.getByRole("link", { name: /Comparer deux candidats/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/comparer"
    );
    expect(screen.getByRole("link", { name: /Suivre les parrainages/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/parrainages"
    );
    // The list is not published yet: the entry says so and points to the previous one.
    expect(
      screen.getByText(/dès leur publication par le Conseil constitutionnel/)
    ).toBeInTheDocument();
    expect(screen.getByText(/la liste de 2022/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voir les montants annoncés/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/montants-annonces"
    );
    expect(screen.getByText(/Sans addition ni classement/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Consulter patrimoine et intérêts/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/patrimoine-et-interets"
    );
    expect(screen.getByText(/Sans montant ni classement/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Consulter les affaires judiciaires/ })
    ).toHaveAttribute("href", "/elections/presidentielle-2027/affaires-judiciaires");
    expect(screen.getAllByRole("link")).toHaveLength(7);
    expect(screen.getByText(/1 a déjà des propositions publiées, sur 2/)).toBeInTheDocument();
    expect(screen.getByText(/16 thèmes/)).toBeInTheDocument();
  });

  it("conserve des compteurs explicites lorsque le corpus est vide", () => {
    render(<HubPrimaryPaths candidacies={[]} themeCount={16} />);

    expect(screen.getByText(/0 ont déjà des propositions publiées, sur 0/)).toBeInTheDocument();
  });

  it("montre toutes les candidatures en cours dans l'ordre reçu, sans les retirées", () => {
    render(
      <HubPrimaryPaths
        candidacies={[
          candidacy({ id: "a", candidateName: "Alix Dupont" }),
          candidacy({ id: "b", candidateName: "Bao Martin", status: "RETIRE" }),
          candidacy({ id: "c", candidateName: "Chloé Petit", status: "PRESSENTI" }),
        ]}
        themeCount={16}
      />
    );

    const faces = screen
      .getAllByRole("img", { hidden: true })
      .map((face) => face.getAttribute("aria-label"));
    expect(faces).toEqual(["Avatar de Alix Dupont", "Avatar de Chloé Petit"]);
    expect(screen.getByText("Candidatures en cours, par ordre alphabétique")).toBeInTheDocument();
  });

  it("garde les entrées sans onglet, pour les largeurs où le bloc est masqué", () => {
    render(<HubSecondaryPaths />);
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/elections/presidentielle-2027/montants-annonces",
      "/elections/presidentielle-2027/patrimoine-et-interets",
      "/elections/presidentielle-2027/affaires-judiciaires",
      "/elections/presidentielle-2027/parrainages",
    ]);
    expect(links[3]).toHaveTextContent("Suivre les parrainages");
  });

  it("ne montre et ne compte que les candidats officiels une fois la liste publiée", () => {
    render(
      <HubPrimaryPaths
        candidacies={[
          candidacy({ id: "a", candidateName: "Alix Dupont", status: "OFFICIAL", measureCount: 4 }),
          candidacy({ id: "b", candidateName: "Bao Martin", status: "DECLARE", measureCount: 2 }),
          candidacy({ id: "c", candidateName: "Chloé Petit", status: "OFFICIAL" }),
        ]}
        themeCount={16}
      />
    );

    const faces = screen
      .getAllByRole("img", { hidden: true })
      .map((face) => face.getAttribute("aria-label"));
    expect(faces).toEqual(["Avatar de Alix Dupont", "Avatar de Chloé Petit"]);
    expect(screen.getByText("Candidats officiels, par ordre alphabétique")).toBeInTheDocument();
    expect(
      screen.getByText("2 candidats officiels, dont 1 avec des propositions publiées.")
    ).toBeInTheDocument();
  });

  it("garde l'entrée des parrainages seule, sous la liste des candidats", () => {
    render(<HubParrainagesEntry />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/elections/presidentielle-2027/parrainages");
  });
});
