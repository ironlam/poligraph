import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { HubCandidacy } from "@/lib/data/hub";
import { HubExplore, HubParrainagesEntry } from "../HubPrimaryPaths";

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

const COMPARISON = <form aria-label="Comparateur" />;

describe("HubExplore", () => {
  it("ne répète pas les onglets : candidats, comparateur et entrées sans onglet", () => {
    render(
      <HubExplore
        candidacies={[candidacy(), candidacy({ id: "c2", measureCount: 3 })]}
        comparison={COMPARISON}
      />
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Explorer la présidentielle" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voir les candidats/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/candidats"
    );
    // The comparison is the form itself, not a card that leads to it.
    expect(screen.getByRole("form", { name: "Comparateur" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Explorer les thèmes/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Comparer deux candidats/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(6);
    expect(screen.getByText(/1 a déjà des propositions publiées, sur 2/)).toBeInTheDocument();
  });

  it("garde les cinq entrées sans onglet, avec titre court et titre complet dans le HTML", () => {
    render(<HubExplore candidacies={[]} comparison={null} />);
    const nav = screen.getByRole("navigation", { name: "Autres entrées de la présidentielle" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/elections/presidentielle-2027/montants-annonces",
      "/elections/presidentielle-2027/patrimoine-et-interets",
      "/elections/presidentielle-2027/affaires-judiciaires",
      "/elections/presidentielle-2027/temps-de-parole",
      "/elections/presidentielle-2027/parrainages",
    ]);
    expect(links[0]).toHaveTextContent("Montants annoncés");
    expect(links[0]).toHaveTextContent("Voir les montants annoncés");
    expect(links[3]).toHaveTextContent("Voir le temps de parole");
    expect(links[4]).toHaveTextContent("Suivre les parrainages");
    // The list is not published yet: the entry says so and points to the previous one.
    expect(within(nav).getByText(/la liste de 2022/)).toBeInTheDocument();
    expect(within(nav).getByText(/Sans addition ni classement/)).toBeInTheDocument();
    expect(within(nav).getByText(/Sans montant ni classement/)).toBeInTheDocument();
  });

  it("conserve des compteurs explicites lorsque le corpus est vide", () => {
    render(<HubExplore candidacies={[]} comparison={null} />);

    expect(screen.getByText(/0 ont déjà des propositions publiées, sur 0/)).toBeInTheDocument();
  });

  it("montre toutes les candidatures en cours dans l'ordre reçu, sans les retirées", () => {
    render(
      <HubExplore
        candidacies={[
          candidacy({ id: "a", candidateName: "Alix Dupont" }),
          candidacy({ id: "b", candidateName: "Bao Martin", status: "RETIRE" }),
          candidacy({ id: "c", candidateName: "Chloé Petit", status: "PRESSENTI" }),
        ]}
        comparison={null}
      />
    );

    const faces = screen
      .getAllByRole("img", { hidden: true })
      .map((face) => face.getAttribute("aria-label"));
    expect(faces).toEqual(["Avatar de Alix Dupont", "Avatar de Chloé Petit"]);
    expect(screen.getByText("Candidatures en cours, par ordre alphabétique")).toBeInTheDocument();
  });

  it("ne montre et ne compte que les candidats officiels une fois la liste publiée", () => {
    render(
      <HubExplore
        candidacies={[
          candidacy({ id: "a", candidateName: "Alix Dupont", status: "OFFICIAL", measureCount: 4 }),
          candidacy({ id: "b", candidateName: "Bao Martin", status: "DECLARE", measureCount: 2 }),
          candidacy({ id: "c", candidateName: "Chloé Petit", status: "OFFICIAL" }),
        ]}
        comparison={null}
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
