import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HubMeasureContext } from "@/lib/data/hub";

vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: vi.fn() }));
vi.mock("@/lib/data/platforms", () => ({ getLatestPlatformsPerParty: vi.fn() }));
vi.mock("@/lib/data/hub", () => ({
  getHubMeasureContext: vi.fn(),
  getHubCandidacyField: vi.fn(),
}));

import { isFeatureEnabled } from "@/lib/feature-flags";
import { getLatestPlatformsPerParty } from "@/lib/data/platforms";
import { getHubCandidacyField, getHubMeasureContext } from "@/lib/data/hub";
import ProgrammesPage, { generateMetadata } from "../page";

const context: HubMeasureContext = {
  electionTitle: "Présidentielle 2027",
  round1Date: new Date("2027-04-11"),
  round2Date: new Date("2027-04-25"),
  dateConfirmed: true,
  electionDescription: null,
  publishableSubjectPageCount: 12,
  hubPublishable: true,
  verifiedMeasureCount: 845,
  lastReviewedAt: new Date("2026-08-30"),
  themes: [],
  featuredSubtopics: [],
  featuredReaderGuides: [],
};

beforeEach(() => {
  vi.mocked(isFeatureEnabled).mockResolvedValue(true);
  vi.mocked(getLatestPlatformsPerParty).mockResolvedValue([]);
  vi.mocked(getHubMeasureContext).mockResolvedValue(context);
  vi.mocked(getHubCandidacyField).mockResolvedValue([]);
});

type Platforms = Awaited<ReturnType<typeof getLatestPlatformsPerParty>>;

function platformFor(slug: string, shortName: string, sourceUrl: string | null) {
  return {
    id: `platform-${slug}`,
    partyId: `party-${slug}`,
    party: { slug, name: `Parti ${shortName}`, shortName, color: "#336699", logoUrl: null },
    election: {
      slug: "europeennes-2024",
      title: "Élections européennes 2024",
      type: "EUROPEENNES",
    },
    proposals: [
      {
        axis: "ECONOMIC_ROLE",
        position: -2,
        summary: `Résumé ${shortName}`,
        sourceUrl,
        sourceExcerpt: "Extrait du programme",
      },
    ],
    _count: { proposals: 1 },
  };
}

describe("page programmes", () => {
  it("centre les métadonnées sur les programmes des partis", () => {
    return generateMetadata({}).then((metadata) => {
      expect(metadata.title).toBe("Programmes politiques 2027 et programmes des partis");
      expect(metadata.description).toContain("partis politiques");
      expect(metadata.alternates?.canonical).toBe("/programmes");
      expect(metadata.robots).toBeUndefined();
    });
  });

  it("noindexe les variantes filtrées du répertoire présidentiel", async () => {
    const metadata = await generateMetadata({
      searchParams: Promise.resolve({ statut: "annoncees" }),
    });
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });

  it("renvoie vers la comparaison du hub au lieu de reprendre ses compteurs", async () => {
    render(await ProgrammesPage({ searchParams: Promise.resolve({}) }));

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Programmes politiques : partis et présidentielle 2027",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /comparer les programmes des candidats/ })
    ).toHaveAttribute("href", "/elections/presidentielle-2027");
    expect(screen.queryByText("845")).not.toBeInTheDocument();
    expect(screen.queryByText("Personnalités documentées")).not.toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("renvoie vers les candidatures tant que le hub n'est pas publiable", async () => {
    vi.mocked(getHubMeasureContext).mockResolvedValue({
      ...context,
      hubPublishable: false,
      publishableSubjectPageCount: 0,
    });

    render(await ProgrammesPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("link", { name: /voir les candidatures/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/candidats"
    );
    expect(screen.queryByRole("link", { name: /comparer les programmes/ })).not.toBeInTheDocument();
  });

  it("compare les positions sourcées des partis, un axe à la fois", async () => {
    vi.mocked(getLatestPlatformsPerParty).mockResolvedValue([
      platformFor("a", "AAA", "https://example.org/a.pdf"),
      platformFor("b", "BBB", "https://example.org/b.pdf"),
    ] as unknown as Platforms);

    render(await ProgrammesPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { name: "Où se situent les partis" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Économie" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByText(/Vers « Intervention publique forte »/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /Source : Parti AAA/ })[0]).toHaveAttribute(
      "href",
      "https://example.org/a.pdf"
    );
  });

  it("n'affiche pas la comparaison tant que les positions ne sont pas sourcées", async () => {
    vi.mocked(getLatestPlatformsPerParty).mockResolvedValue([
      platformFor("a", "AAA", null),
      platformFor("b", "BBB", null),
    ] as unknown as Platforms);

    render(await ProgrammesPage({ searchParams: Promise.resolve({}) }));

    expect(screen.queryByRole("heading", { name: "Où se situent les partis" })).toBeNull();
  });

  it("liste les partis de la campagne avec ce qui est documenté pour chacun", async () => {
    vi.mocked(getHubCandidacyField).mockResolvedValue([
      {
        id: "c1",
        candidateName: "Camille Exemple",
        politicianSlug: "camille-exemple",
        photoUrl: null,
        blobPhotoUrl: null,
        status: "DECLARE",
        sourceUrl: "https://example.com/source",
        sourceLabel: "Source",
        partyLabel: "Parti Exemple",
        partyColor: null,
        partyShortName: null,
        partyLogoUrl: null,
        partySlug: "parti-exemple",
        partyName: "Parti Exemple",
        measureCount: 14,
        themesCoveredCount: 6,
        programmeAbsence: null,
      },
    ]);

    render(await ProgrammesPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { name: "Les partis de la campagne" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Parti Exemple/ })).toHaveAttribute(
      "href",
      "/elections/presidentielle-2027/candidats/camille-exemple"
    );
    expect(screen.getByText("Mesures 2027")).toBeInTheDocument();
  });
});
