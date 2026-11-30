import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const search = vi.fn();
vi.mock("@/lib/presidentielle/corpus-search", () => ({
  searchPresidentialCorpus: (...args: unknown[]) => search(...args),
}));

import PresidentialSearchPage, { generateMetadata } from "./page";

const SUBTOPIC_RESULT = {
  query: "Accès aux soins",
  total: 74,
  subjects: [],
  candidacies: [],
  measures: [
    {
      type: "measure",
      id: "m2",
      text: "Ouvrir des centres de santé",
      url: "/elections/presidentielle-2027/mesures/m2",
      candidateName: "Camille Rivière",
      candidateSlug: "camille-riviere",
      theme: "SANTE",
      precision: null,
      sourceLabel: null,
      sourceUrl: null,
    },
  ],
  filter: {
    type: "subtopic",
    slug: "acces-aux-soins",
    label: "Accès aux soins",
    theme: "SANTE",
    subtopicTotal: 74,
    candidates: [
      { slug: "alex-martin", name: "Alex Martin", count: 44 },
      { slug: "camille-riviere", name: "Camille Rivière", count: 30 },
    ],
    candidate: null,
  },
  page: 1,
  totalPages: 2,
};

describe("page complète de recherche présidentielle", () => {
  beforeEach(() => {
    search.mockReset();
    search.mockResolvedValue({
      query: "logement",
      total: 1,
      subjects: [],
      candidacies: [],
      measures: [
        {
          type: "measure",
          id: "m1",
          text: "Construire davantage de logements accessibles sur tout le territoire",
          url: "/elections/presidentielle-2027/mesures/m1",
          candidateName: "Camille Rivière",
          candidateSlug: "camille-riviere",
          theme: "LOGEMENT_URBANISME",
          precision: null,
          sourceLabel: null,
          sourceUrl: null,
        },
      ],
    });
  });

  it("reste partageable mais noindex avec un canonical sans requête", async () => {
    const metadata = await generateMetadata({ searchParams: Promise.resolve({ q: "logement" }) });
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.alternates?.canonical).toBe("/elections/presidentielle-2027/recherche");
    expect(metadata.title).toBe("Recherche dans le corpus présidentielle 2027");
    // Naming a free-text search in the title would cost a second retrieval call.
    expect(search).not.toHaveBeenCalled();
  });

  it("nomme le sous-thème dans le titre sans le rendre indexable, filtre candidat compris", async () => {
    search.mockResolvedValue(SUBTOPIC_RESULT);
    const metadata = await generateMetadata({
      searchParams: Promise.resolve({ "sous-theme": "acces-aux-soins" }),
    });
    expect(metadata.title).toBe("Accès aux soins : mesures des candidats à la présidentielle 2027");
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.alternates?.canonical).toBe("/elections/presidentielle-2027/recherche");

    search.mockResolvedValue({
      ...SUBTOPIC_RESULT,
      total: 30,
      filter: {
        ...SUBTOPIC_RESULT.filter,
        candidate: { slug: "camille-riviere", name: "Camille Rivière" },
      },
    });
    const filtered = await generateMetadata({
      searchParams: Promise.resolve({
        "sous-theme": "acces-aux-soins",
        candidat: "camille-riviere",
      }),
    });
    expect(filtered.title).toBe(
      "Accès aux soins : mesures de Camille Rivière, présidentielle 2027"
    );
    expect(filtered.robots).toEqual({ index: false, follow: true });
  });

  it("affiche un état HTML accessible sans lancer la recherche lorsque le quota est atteint", async () => {
    render(
      await PresidentialSearchPage({
        searchParams: Promise.resolve({ q: "retraites", limite: "1" }),
      })
    );

    expect(search).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Trop de recherches ont été lancées en peu de temps"
    );
  });

  it("ne présente pas un sous-thème valide comme introuvable lorsque le quota est atteint", async () => {
    render(
      await PresidentialSearchPage({
        searchParams: Promise.resolve({ "sous-theme": "acces-aux-soins", limite: "1" }),
      })
    );

    expect(search).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { level: 1, name: "Recherche momentanément indisponible" })
    ).toBeInTheDocument();
    expect(screen.queryByText("Sous-thème introuvable")).not.toBeInTheDocument();
  });

  it("affiche le texte complet et le lien canonique de la mesure", async () => {
    render(await PresidentialSearchPage({ searchParams: Promise.resolve({ q: "logement" }) }));
    expect(
      screen.getByRole("heading", { level: 1, name: "Résultats pour « logement »" })
    ).toBeInTheDocument();
    const link = screen.getByRole("link", {
      name: /Construire davantage de logements accessibles sur tout le territoire/,
    });
    expect(link).toHaveAttribute("href", "/elections/presidentielle-2027/mesures/m1");
    expect(search).toHaveBeenCalledWith("presidentielle-2027", "logement", 50, {
      subtopicSlug: undefined,
      page: 1,
      strategy: "hybrid",
    });
  });

  it("regroupe les mesures, expose leur source et prépare une comparaison", async () => {
    search.mockResolvedValue({
      query: "transports",
      total: 2,
      subjects: [],
      candidacies: [],
      measures: [
        {
          type: "measure",
          id: "m1",
          text: "Développer les trains de nuit",
          url: "/elections/presidentielle-2027/mesures/m1",
          candidateName: "Camille Rivière",
          candidateSlug: "camille-riviere",
          theme: "TRANSPORTS",
          precision: null,
          sourceLabel: "PROGRAMME_CANDIDAT",
          sourceUrl: "https://example.org/camille",
        },
        {
          type: "measure",
          id: "m2",
          text: "Renforcer les transports régionaux",
          url: "/elections/presidentielle-2027/mesures/m2",
          candidateName: "Alex Martin",
          candidateSlug: "alex-martin",
          theme: "TRANSPORTS",
          precision: null,
          sourceLabel: "PROGRAMME_CANDIDAT",
          sourceUrl: "https://example.org/alex",
        },
      ],
    });

    render(await PresidentialSearchPage({ searchParams: Promise.resolve({ q: "transports" }) }));

    expect(screen.getByRole("heading", { level: 3, name: "Transports" })).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /ouvrir dans un nouvel onglet/ })[0]
    ).toHaveAttribute("href", "https://example.org/camille");
    expect(screen.getByRole("link", { name: /Comparer ces candidats/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/comparer?candidat=camille-riviere&candidat=alex-martin&theme=transports"
    );
  });

  it("transmet le slug validé et affiche la pagination d'un sous-thème", async () => {
    search.mockResolvedValue(SUBTOPIC_RESULT);

    render(
      await PresidentialSearchPage({
        searchParams: Promise.resolve({ "sous-theme": "acces-aux-soins" }),
      })
    );

    expect(search).toHaveBeenCalledWith("presidentielle-2027", "", 50, {
      subtopicSlug: "acces-aux-soins",
      page: 1,
      strategy: "lexical",
    });
    expect(screen.getByRole("link", { name: "Suivant" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/recherche?sous-theme=acces-aux-soins&page=2"
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Mesures sur « Accès aux soins »" })
    ).toBeInTheDocument();
    // The trail is the single way back to the theme: no eyebrow, no second "back" link, no
    // "in <theme>" line repeating it under the title.
    expect(screen.getAllByRole("link", { name: "Santé" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Santé" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/themes/sante"
    );
    expect(screen.queryByText("Sous-thème")).not.toBeInTheDocument();
    expect(screen.queryByText(/Retour à la thématique|Retour au hub/)).not.toBeInTheDocument();
    expect(screen.getByText("74 mesures de 2 candidats")).toBeInTheDocument();

    // Candidates come right under the h1: no generic "Mesures" title, no theme title.
    expect(screen.queryByRole("heading", { name: "Mesures" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Santé" })).not.toBeInTheDocument();
    const candidateHeading = screen.getByRole("heading", { level: 2, name: /Camille Rivière/ });
    const candidateLink = within(candidateHeading).getByRole("link", { name: "Camille Rivière" });
    expect(candidateLink).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/candidats/camille-riviere"
    );

    const measureLink = screen.getByRole("link", { name: "Ouvrir des centres de santé" });
    // The smaller type must not shrink the tap area below the 44 px minimum (AGENTS.md).
    expect(measureLink).toHaveClass("min-h-11");
    expect(candidateLink).toHaveClass("min-h-11");
    const newSearch = screen.getByRole("search");
    expect(
      screen.getByRole("searchbox", { name: /mesure, un thème ou un candidat/ })
    ).toBeVisible();
    expect(
      measureLink.compareDocumentPosition(newSearch) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("propose chaque candidat du sous-thème en lien de filtre rendu côté serveur", async () => {
    search.mockResolvedValue(SUBTOPIC_RESULT);
    render(
      await PresidentialSearchPage({
        searchParams: Promise.resolve({ "sous-theme": "acces-aux-soins" }),
      })
    );

    const filter = screen.getByRole("navigation", { name: "Filtrer par candidat" });
    expect(within(filter).getByText("Filtrer par candidat")).toBeInTheDocument();
    const all = within(filter).getByRole("link", { name: /Tous les candidats/ });
    expect(all).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/recherche?sous-theme=acces-aux-soins"
    );
    expect(all).toHaveAttribute("aria-current", "true");
    const alex = within(filter).getByRole("link", { name: /Alex Martin/ });
    expect(alex).toHaveTextContent("44");
    expect(alex).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/recherche?sous-theme=acces-aux-soins&candidat=alex-martin"
    );
    // Subtopics x candidates is a multiplicative space of noindex pages: not offered to crawlers.
    expect(alex).toHaveAttribute("rel", "nofollow");
    expect(alex).toHaveClass("min-h-11");
    // Two names fit on any screen: the search field only appears on long lists.
    expect(within(filter).queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("transmet le candidat choisi, l'annonce et le conserve dans la pagination", async () => {
    search.mockResolvedValue({
      ...SUBTOPIC_RESULT,
      total: 30,
      filter: {
        ...SUBTOPIC_RESULT.filter,
        candidate: { slug: "camille-riviere", name: "Camille Rivière" },
      },
      page: 1,
      totalPages: 2,
    });
    render(
      await PresidentialSearchPage({
        searchParams: Promise.resolve({
          "sous-theme": "acces-aux-soins",
          candidat: "camille-riviere",
        }),
      })
    );

    expect(search).toHaveBeenCalledWith("presidentielle-2027", "", 50, {
      subtopicSlug: "acces-aux-soins",
      candidateSlug: "camille-riviere",
      page: 1,
      strategy: "lexical",
    });
    expect(screen.getByText("30 mesures de Camille Rivière sur 74")).toBeInTheDocument();
    const filter = screen.getByRole("navigation", { name: "Filtrer par candidat" });
    expect(within(filter).getByRole("link", { name: /Camille Rivière/ })).toHaveAttribute(
      "aria-current",
      "true"
    );
    expect(
      within(filter).getByRole("link", { name: "Voir les 74 mesures de tous les candidats" })
    ).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/recherche?sous-theme=acces-aux-soins"
    );
    expect(screen.getByRole("link", { name: "Suivant" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/recherche?sous-theme=acces-aux-soins&candidat=camille-riviere&page=2"
    );
  });

  it("n'envoie pas de filtre candidat à une recherche libre", async () => {
    render(
      await PresidentialSearchPage({
        searchParams: Promise.resolve({ q: "logement", candidat: "camille-riviere" }),
      })
    );
    expect(search.mock.calls[0]?.[3]).toMatchObject({ candidateSlug: undefined });
    expect(screen.getByRole("link", { name: /Retour au hub/ })).toBeInTheDocument();
  });

  it("présente un thème comme un résultat sans message vide ni promesse de comparabilité", async () => {
    search.mockResolvedValue({
      query: "Logement",
      total: 1,
      subjects: [
        {
          type: "subject",
          theme: "LOGEMENT_URBANISME",
          label: "Logement & Urbanisme",
          url: "/elections/presidentielle-2027/themes/logement-urbanisme",
        },
      ],
      candidacies: [],
      measures: [],
    });

    render(
      await PresidentialSearchPage({
        searchParams: Promise.resolve({ q: "Logement" }),
      })
    );

    expect(screen.getByRole("heading", { level: 2, name: "Thématiques" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Logement & Urbanisme/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/themes/logement-urbanisme"
    );
    expect(screen.queryByText(/Aucun résultat/)).not.toBeInTheDocument();
    expect(screen.queryByText(/thème comparable/)).not.toBeInTheDocument();
  });

  it("reprend l'état vide prudent du handoff", async () => {
    search.mockResolvedValue({
      query: "inconnu",
      total: 0,
      subjects: [],
      candidacies: [],
      measures: [],
    });
    render(await PresidentialSearchPage({ searchParams: Promise.resolve({ q: "inconnu" }) }));
    expect(
      screen.getByRole("heading", { name: "Aucun résultat pour « inconnu »" })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Cette absence ne prouve pas qu'une proposition n'existe pas/)
    ).toBeInTheDocument();
  });
});
