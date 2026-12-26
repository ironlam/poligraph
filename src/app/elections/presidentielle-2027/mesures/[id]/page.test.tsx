import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";

const getDetail = vi.fn();
const notFound = vi.fn(() => {
  throw new Error("NOT_FOUND");
});
vi.mock("@/lib/data/presidential-measure-detail", () => ({
  getPublicPresidentialMeasureDetail: (...args: unknown[]) => getDetail(...args),
}));
vi.mock("@/components/elections/ParliamentThemeBridgeLoader", () => ({
  ParliamentThemeBridgeLoader: () => null,
}));
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));

const detail = {
  id: "measure-1",
  slug: "camille-riviere-construire-davantage-de-logements-accessibles",
  electionSlug: "presidentielle-2027",
  theme: "LOGEMENT_URBANISME",
  text: "Construire davantage de logements accessibles",
  details: "La source précise les **territoires concernés** et le calendrier annoncé.",
  contextClaims: [
    {
      text: "La source précise les territoires concernés et le calendrier annoncé.",
      documentUrl: "https://example.org/programme",
      references: [
        { unitId: "pdf-12-u001", page: 12 },
        { unitId: "pdf-12-u002", page: 12 },
      ],
    },
  ],
  precision: "CHIFFREE",
  attribution: "PERSONAL",
  reviewedAt: new Date("2026-08-20T00:00:00Z"),
  publishedAt: new Date("2026-08-21T00:00:00Z"),
  validFrom: new Date("2026-08-10T00:00:00Z"),
  programEdition: {
    label: "Programme pour 2027",
    publishedAt: new Date("2026-08-10T00:00:00Z"),
    documentUrl: "https://example.org/programme-complet",
  },
  candidate: {
    name: "Camille Rivière",
    slug: "camille-riviere",
    photoUrl: null,
    blobPhotoUrl: null,
    party: null,
  },
  subtopics: [
    {
      slug: "logement-social",
      label: "Logement social",
      description: "Construction, attribution et financement du logement social.",
    },
  ],
  readerGuides: [],
  sources: [
    {
      id: "source-1",
      sourceKind: "PROGRAMME_CANDIDAT",
      tier: "PRIMARY",
      url: "https://example.org/programme",
      page: "p. 12",
      startAtSeconds: null,
      excerpt: null,
      publishedAt: new Date("2026-08-10T00:00:00Z"),
    },
  ],
  votes: [],
  parliamentLinks: [],
  otherPositions: [],
  relatedMeasures: [],
};

describe("page publique d'une mesure présidentielle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getDetail.mockResolvedValue(detail);
  });

  it("rend une mesure publique avec les labels centraux et ses liens canoniques", async () => {
    const { default: Page } = await import("./page");
    render(
      <TooltipProvider>
        {await Page({ params: Promise.resolve({ id: "measure-1" }) })}
      </TooltipProvider>
    );
    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveTextContent(detail.text);
    expect(title).toHaveClass("max-w-[36ch]");
    expect(title.closest("article")).toHaveClass("max-w-6xl");
    expect(screen.queryByText("Objectif quantifié")).not.toBeInTheDocument();
    expect(screen.getByText("Source primaire")).toBeInTheDocument();
    expect(screen.getByText("Programme de candidature")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Contexte et précisions" })).toBeInTheDocument();
    expect(screen.getByText("Vérifier les affirmations dans la source")).toBeInTheDocument();
    const evidenceLinks = screen.getAllByRole("link", {
      name: "Consulter l'extrait source, page 12, lien externe",
    });
    expect(evidenceLinks).toHaveLength(1);
    expect(evidenceLinks[0]).toHaveAttribute("href", "https://example.org/programme");
    expect(screen.getByRole("heading", { name: "Dans le programme" })).toBeInTheDocument();
    expect(screen.getByText("Formulée personnellement")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Consulter le programme/ })).toHaveAttribute(
      "href",
      "https://example.org/programme-complet"
    );
    expect(screen.getByText("territoires concernés")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Notions abordées" })).toBeInTheDocument();
    expect(screen.getByText("Logement social")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Logement social" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/recherche?sous-theme=logement-social"
    );
    expect(
      screen.getByText("Construction, attribution et financement du logement social.")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Camille Rivière/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/candidats/camille-riviere"
    );
    expect(screen.getByRole("link", { name: "Voir la méthode" })).toHaveAttribute(
      "href",
      "/methodologie/mesures-presidentielle-2027"
    );
    expect(screen.queryByRole("link", { name: /^Comparer les programmes sur / })).toBeNull();
  });

  it("propose des mesures factuelles d'autres personnalités quand elles existent", async () => {
    getDetail.mockResolvedValue({
      ...detail,
      relatedMeasures: [
        {
          slug: "alex-martin-encadrer-les-loyers",
          text: "Encadrer les loyers dans les zones tendues",
          candidateName: "Alex Martin",
          candidateSlug: "alex-martin",
          party: "Parti Test",
          sharedSubtopics: [{ slug: "encadrement-loyers", label: "Encadrement des loyers" }],
        },
      ],
    });
    const { default: Page } = await import("./page");
    render(
      <TooltipProvider>
        {await Page({ params: Promise.resolve({ id: "measure-1" }) })}
      </TooltipProvider>
    );

    expect(
      screen.getByRole("heading", { name: "Ce que proposent d'autres candidates et candidats" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Alex Martin/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/mesures/alex-martin-encadrer-les-loyers"
    );
    expect(
      screen.getByRole("link", {
        name: /^Comparer les programmes sur /,
      })
    ).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/comparer?candidat=camille-riviere&theme=logement-urbanisme"
    );
    expect(screen.getByText("Encadrement des loyers")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Encadrement des loyers" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/recherche?sous-theme=encadrement-loyers"
    );
  });

  it("affiche l'autre position de la même personne, datée et sourcée, sans la juger", async () => {
    getDetail.mockResolvedValue({
      ...detail,
      otherPositions: [
        {
          slug: "camille-riviere-geler-les-constructions",
          text: "Geler les constructions neuves",
          validFrom: new Date("2026-12-02T00:00:00Z"),
          attribution: "PARTY_PROGRAM",
          programLabel: null,
          checkedAt: new Date("2026-12-25T00:00:00Z"),
          source: {
            sourceKind: "INTERVIEW_PRESSE",
            url: "https://www.youtube.com/watch?v=abc",
            page: null,
            startAtSeconds: 1389,
          },
        },
      ],
    });
    const { default: Page } = await import("./page");
    render(
      <TooltipProvider>
        {await Page({ params: Promise.resolve({ id: "measure-1" }) })}
      </TooltipProvider>
    );
    expect(
      screen.getByRole("heading", { name: "Autre position sur ce sujet" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Geler les constructions neuves" })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/mesures/camille-riviere-geler-les-constructions"
    );
    expect(screen.getByRole("link", { name: /^Voir le passage à 23:09/ })).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=abc&t=1389s"
    );
    expect(document.body.textContent).not.toMatch(/contradict/i);
  });

  it("affiche un repère sourcé dans le contenu plutôt que dans une infobulle", async () => {
    getDetail.mockResolvedValue({
      ...detail,
      readerGuides: [
        {
          slug: "zones-faibles-emissions",
          label: "Zone à faibles émissions (ZFE)",
          definition:
            "Un périmètre routier où la circulation des véhicules les plus polluants est restreinte.",
          sourceUrl: "https://www.ecologie.gouv.fr/zfe",
          sourceLabel: "Zones à faibles émissions",
          sourcePublisher: "Ministère de la Transition écologique",
          reviewedAt: new Date("2026-08-31T00:00:00Z"),
        },
      ],
    });
    const { default: Page } = await import("./page");
    render(
      <TooltipProvider>
        {await Page({ params: Promise.resolve({ id: "measure-1" }) })}
      </TooltipProvider>
    );
    expect(screen.getByRole("heading", { name: "Repères pour comprendre" })).toBeInTheDocument();
    expect(screen.getByText(/Un périmètre routier/)).toBeVisible();
    expect(
      screen.getByRole("link", { name: /Consulter la source Zones à faibles émissions/ })
    ).toHaveAttribute("href", "https://www.ecologie.gouv.fr/zfe");
  });

  it("place les explications avant les sources, avec un accès direct aux sources", async () => {
    getDetail.mockResolvedValue({
      ...detail,
      readerGuides: [
        {
          slug: "zones-faibles-emissions",
          label: "Zone à faibles émissions (ZFE)",
          definition: "Un périmètre routier où la circulation est restreinte.",
          sourceUrl: "https://www.ecologie.gouv.fr/zfe",
          sourceLabel: "Zones à faibles émissions",
          sourcePublisher: "Ministère de la Transition écologique",
          reviewedAt: new Date("2026-08-31T00:00:00Z"),
        },
      ],
    });
    const { default: Page } = await import("./page");
    render(
      <TooltipProvider>
        {await Page({ params: Promise.resolve({ id: "measure-1" }) })}
      </TooltipProvider>
    );
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    const positions = [
      "Contexte et précisions",
      "Repères pour comprendre",
      "Dans le programme",
      "Sources",
    ].map((title) => headings.indexOf(title));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(screen.getByRole("link", { name: "Voir la source" })).toHaveAttribute(
      "href",
      "#sources"
    );
  });

  it("signale une source vidéo et ouvre YouTube au bon passage", async () => {
    getDetail.mockResolvedValue({
      ...detail,
      sources: [
        ...detail.sources,
        {
          id: "source-2",
          sourceKind: "DISCOURS_CAMPAGNE",
          tier: "PRIMARY",
          url: "https://www.youtube.com/watch?v=-Nb_bTgARWw",
          page: "22:41",
          startAtSeconds: 1361,
          excerpt: null,
          publishedAt: new Date("2026-10-14T00:00:00Z"),
        },
        {
          id: "source-3",
          sourceKind: "INTERVIEW_PRESSE",
          tier: "PRIMARY",
          url: "https://europe.tv5monde.com/fr/guide-tv/l-heure-de-verite/philippe",
          page: "08:28",
          startAtSeconds: 508,
          excerpt: null,
          publishedAt: new Date("2026-10-08T00:00:00Z"),
        },
      ],
    });
    const { default: Page } = await import("./page");
    render(
      <TooltipProvider>
        {await Page({ params: Promise.resolve({ id: "measure-1" }) })}
      </TooltipProvider>
    );
    const video = screen.getByRole("link", { name: /Voir le passage à 22:41/ });
    expect(video).toHaveAttribute("href", "https://www.youtube.com/watch?v=-Nb_bTgARWw&t=1361s");
    expect(video).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getAllByText("Vidéo")).toHaveLength(2);
    // Hors YouTube, le lien ouvre la page : le libellé ne promet pas de saut.
    const tv5 = screen.getByRole("link", { name: /Consulter la vidéo \(passage à 08:28\)/ });
    expect(tv5).toHaveAttribute(
      "href",
      "https://europe.tv5monde.com/fr/guide-tv/l-heure-de-verite/philippe"
    );
    expect(screen.queryByRole("link", { name: /Voir le passage à 08:28/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Passage à 22:41/)).toBeInTheDocument();
    // La source document garde son rendu d'origine, sans pastille.
    expect(screen.getByText(/· p\. 12/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Consulter la source externe/ })).toHaveAttribute(
      "href",
      "https://example.org/programme"
    );
  });

  it("affiche l'extrait du document sous sa source, sans rien ajouter quand il manque", async () => {
    getDetail.mockResolvedValue({
      ...detail,
      sources: [
        {
          ...detail.sources[0],
          excerpt:
            "Nous rendrons obligatoire une empreinte de décision sur chaque texte important.",
        },
      ],
    });
    const { default: Page } = await import("./page");
    const { unmount } = render(
      <TooltipProvider>
        {await Page({ params: Promise.resolve({ id: "measure-1" }) })}
      </TooltipProvider>
    );
    expect(screen.getByText(/Dans le document source/)).toBeInTheDocument();
    expect(
      screen.getByText(
        /Nous rendrons obligatoire une empreinte de décision sur chaque texte important/
      )
    ).toBeInTheDocument();
    unmount();

    getDetail.mockResolvedValue(detail);
    render(
      <TooltipProvider>
        {await Page({ params: Promise.resolve({ id: "measure-1" }) })}
      </TooltipProvider>
    );
    expect(screen.queryByText(/Dans le document source/)).not.toBeInTheDocument();
  });

  it("n'invente aucun vote quand aucun lien public n'existe", async () => {
    const { default: Page } = await import("./page");
    render(
      <TooltipProvider>
        {await Page({ params: Promise.resolve({ id: "measure-1" }) })}
      </TooltipProvider>
    );
    expect(
      screen.queryByRole("heading", { name: "Votes parlementaires liés" })
    ).not.toBeInTheDocument();
  });

  it("affiche le texte parlementaire relié sans présenter de vote sur la mesure", async () => {
    getDetail.mockResolvedValue({
      ...detail,
      parliamentLinks: [
        {
          dossierSlug: "dossier-1",
          title: "Dossier relié",
          status: "ADOPTE",
          linkKind: "BROADER_TEXT",
          finalVotes: [],
        },
      ],
    });
    const { default: Page } = await import("./page");
    render(
      <TooltipProvider>
        {await Page({ params: Promise.resolve({ id: "measure-1" }) })}
      </TooltipProvider>
    );
    expect(screen.getByRole("heading", { name: "Cette mesure au Parlement" })).toBeInTheDocument();
    expect(
      screen.getByText("Un texte connexe aborde ce sujet, plus largement ou plus partiellement.")
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Votes parlementaires liés" })
    ).not.toBeInTheDocument();
  });

  it("renvoie notFound pour toute mesure refusée par le loader public", async () => {
    getDetail.mockResolvedValue(null);
    const { default: Page } = await import("./page");
    await expect(Page({ params: Promise.resolve({ id: "measure-fermee" }) })).rejects.toThrow(
      "NOT_FOUND"
    );
  });

  it("ne fuit aucun texte fermé dans les métadonnées", async () => {
    getDetail.mockResolvedValue(null);
    const { generateMetadata } = await import("./page");
    const metadata = await generateMetadata({
      params: Promise.resolve({ id: "measure-fermee" }),
    });
    expect(metadata.title).toBe("Mesure indisponible");
    expect(metadata.description).toBeUndefined();
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });

  it("produit un canonical propre uniquement pour une mesure publique", async () => {
    const { generateMetadata } = await import("./page");
    const metadata = await generateMetadata({
      params: Promise.resolve({ id: "measure-1" }),
    });
    expect(metadata.alternates?.canonical).toBe(
      "/elections/presidentielle-2027/mesures/camille-riviere-construire-davantage-de-logements-accessibles"
    );
  });
});
