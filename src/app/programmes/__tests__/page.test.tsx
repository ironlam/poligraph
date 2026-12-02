import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HubMeasureContext } from "@/lib/data/hub";

vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: vi.fn() }));
vi.mock("@/lib/data/platforms", () => ({ getLatestPlatformsPerParty: vi.fn() }));
vi.mock("@/lib/data/hub", () => ({ getHubMeasureContext: vi.fn() }));

import { isFeatureEnabled } from "@/lib/feature-flags";
import { getLatestPlatformsPerParty } from "@/lib/data/platforms";
import { getHubMeasureContext } from "@/lib/data/hub";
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
});

describe("page programmes", () => {
  it("centre les métadonnées sur les programmes des partis", () => {
    return generateMetadata({}).then((metadata) => {
      expect(metadata.title).toBe("Programmes des partis politiques");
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
      screen.getByRole("heading", { level: 1, name: "Programmes des partis politiques" })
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
});
