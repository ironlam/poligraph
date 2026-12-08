import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/data/presidential-reader-guides", () => ({
  getPresidentialReaderGuide: vi.fn(),
}));

vi.mock("@/lib/data/motions-de-censure", () => ({ getCensureSummary: vi.fn() }));

import { render, screen } from "@testing-library/react";
import { getCensureSummary } from "@/lib/data/motions-de-censure";
import { getPresidentialReaderGuide } from "@/lib/data/presidential-reader-guides";
import Page, { generateMetadata } from "../page";

const mockGet = vi.mocked(getPresidentialReaderGuide);
const mockCensure = vi.mocked(getCensureSummary);

const censureSummary = {
  total: 57,
  adopted: 1,
  afterArticle493: 39,
  since: 2022,
  recent: [
    {
      slug: "motion-2026-02-02",
      title: "la motion de censure déposée en application de l'article 49, alinéa 3",
      votingDate: new Date("2026-02-02T00:00:00.000Z"),
      legislature: 17,
      votesFor: 260,
      requiredMajority: 289,
      adopted: false,
      article: "49-3" as const,
      government: { slug: "lecornu-2", name: "Gouvernement Sébastien Lecornu II" },
      sourceUrl: null,
    },
  ],
};

const guideBase = {
  aliases: [],
  sourceUrl: "https://www.vie-publique.fr/fiches/19494",
  sourceLabel: "Source",
  sourcePublisher: "Vie publique",
  reviewedAt: new Date("2026-11-01T00:00:00.000Z"),
  indexable: true,
  candidateCount: 0,
  themes: [],
  measures: [],
};

function props(slug = "zones-faibles-emissions") {
  return { params: Promise.resolve({ slug }) };
}

beforeEach(() => {
  mockGet.mockReset();
  mockCensure.mockReset();
  mockCensure.mockResolvedValue(censureSummary);
});

describe("métadonnées d'un repère présidentiel", () => {
  it("rend un repère substantiel indexable avec un canonical stable", async () => {
    mockGet.mockResolvedValue({
      slug: "zones-faibles-emissions",
      label: "Zone à faibles émissions (ZFE)",
      definition:
        "Une zone à faibles émissions limite la circulation des véhicules les plus polluants dans un périmètre défini.",
      indexable: true,
    } as never);

    const metadata = await generateMetadata(props());
    expect(metadata.robots).toBeUndefined();
    expect(metadata.alternates?.canonical).toBe(
      "/elections/presidentielle-2027/reperes/zones-faibles-emissions"
    );
    expect(String(metadata.title)).toContain("Zone à faibles émissions");
    expect(metadata.description).toContain("Retrouvez les mesures");
    expect(mockCensure).not.toHaveBeenCalled();
  });

  it("nomme le 49.3 et la motion de censure sans modifier son indexation", async () => {
    mockGet.mockResolvedValue({
      slug: "article-49-3",
      label: "Article 49.3 de la Constitution",
      definition: "Définition sourcée de la procédure.",
      indexable: true,
    } as never);
    const metadata = await generateMetadata(props("article-49-3"));
    expect(metadata.title).toBe("49.3 : définition, motion de censure et mesures pour 2027");
    expect(metadata.description).toBe(
      "Le 49.3 fait adopter un texte sans vote, sauf motion de censure adoptée. 57 motions de censure votées depuis 2022, dont 39 après un 49.3 ; 1 adoptée."
    );
    expect(String(metadata.description).length).toBeLessThanOrEqual(155);
    expect(metadata.robots).toBeUndefined();
    expect(metadata.alternates?.canonical).toBe(
      "/elections/presidentielle-2027/reperes/article-49-3"
    );
  });

  it("garde un repère mince hors index", async () => {
    mockGet.mockResolvedValue({
      slug: "terme-court",
      label: "Terme court",
      definition: "Définition courte.",
      indexable: false,
    } as never);

    const metadata = await generateMetadata(props("terme-court"));
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });

  it("garde une URL inconnue hors index", async () => {
    mockGet.mockResolvedValue(null);
    const metadata = await generateMetadata(props("inconnu"));
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });
});

describe("page d'un repère présidentiel", () => {
  it("affiche les chiffres de la censure et les liens sur le repère 49.3", async () => {
    mockGet.mockResolvedValue({
      ...guideBase,
      slug: "article-49-3",
      label: "Article 49.3 de la Constitution",
      definition: "Définition sourcée de la procédure.",
    } as never);
    render(await Page(props("article-49-3")));

    expect(
      screen.getByRole("heading", { name: "Le 49.3 et la censure en chiffres" })
    ).toBeInTheDocument();
    expect(screen.getByText("déposées après un 49.3").nextSibling).toHaveTextContent("39");
    expect(
      screen.getByRole("link", {
        name: "Motion du 2 février 2026 : 260 voix pour sur 289 requises",
      })
    ).toHaveAttribute("href", "/parlement/votes/motion-2026-02-02");
    expect(screen.getByRole("link", { name: /Toutes les motions de censure/ })).toHaveAttribute(
      "href",
      "/parlement/motions-de-censure"
    );
    expect(screen.getByRole("link", { name: /Budget et dette/ })).toHaveAttribute(
      "href",
      "/comprendre/budget-et-dette"
    );
  });

  it("montre les deux Shorts du 49.3 sous les chiffres, sans iframe au chargement", async () => {
    mockGet.mockResolvedValue({
      ...guideBase,
      slug: "article-49-3",
      label: "Article 49.3 de la Constitution",
      definition: "Définition sourcée de la procédure.",
    } as never);
    const { container } = render(await Page(props("article-49-3")));

    expect(screen.getByRole("heading", { name: "Le 49.3 en vidéo" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Lire la vidéo : / })).toHaveLength(2);
    expect(container.querySelector("iframe")).toBeNull();
    const videoLd = [...container.querySelectorAll('script[type="application/ld+json"]')]
      .map((script) => JSON.parse(script.textContent ?? "null"))
      .find((data) => Array.isArray(data) && data[0]?.["@type"] === "VideoObject");
    expect(videoLd).toHaveLength(2);
    expect(videoLd[0].uploadDate).toBe("2026-11-08");
  });

  it("n'affiche ni bloc ni lecture de la censure sur un autre repère", async () => {
    mockGet.mockResolvedValue({
      ...guideBase,
      slug: "zones-faibles-emissions",
      label: "Zone à faibles émissions (ZFE)",
      definition: "Définition sourcée.",
    } as never);
    render(await Page(props()));

    expect(screen.queryByRole("heading", { name: /censure en chiffres/ })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Pour aller plus loin" })).toBeNull();
    expect(screen.queryByRole("heading", { name: /en vidéo/ })).toBeNull();
    expect(mockCensure).not.toHaveBeenCalled();
  });
});
