import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HubMeasureContext } from "@/lib/data/hub";

// Mocked so importing the page pulls no @/lib/db: the data authorities are exercised in their
// own integration tests. Here we only check the metadata mapping.
vi.mock("@/lib/data/hub", () => ({
  getHubCandidacyField: vi.fn(),
  getHubMeasureContext: vi.fn(),
  getHubLatestUpdates: vi.fn(),
}));
vi.mock("@/lib/data/hub-press", () => ({ getHubPress: vi.fn() }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: vi.fn() }));

import { getHubCandidacyField, getHubMeasureContext } from "@/lib/data/hub";
import { generateMetadata } from "../page";

const mockGetContext = vi.mocked(getHubMeasureContext);
const mockGetField = vi.mocked(getHubCandidacyField);

function context(over: Partial<HubMeasureContext> = {}): HubMeasureContext {
  return {
    electionTitle: "Présidentielle 2027",
    round1Date: new Date("2027-04-11"),
    round2Date: new Date("2027-04-25"),
    dateConfirmed: true,
    electionDescription: null,
    publishableSubjectPageCount: 0,
    hubPublishable: false,
    verifiedMeasureCount: 0,
    lastReviewedAt: null,
    themes: [],
    featuredSubtopics: [],
    featuredReaderGuides: [],
    ...over,
  };
}

beforeEach(() => {
  mockGetContext.mockReset();
  mockGetField.mockReset();
  mockGetField.mockResolvedValue([]);
});

describe("generateMetadata du hub présidentielle", () => {
  it("porte l'intention de comparer les programmes 2027", async () => {
    mockGetContext.mockResolvedValue(context({ hubPublishable: true }));
    const meta = await generateMetadata();
    expect(String(meta.title)).toBe("Programmes présidentielle 2027 : comparer les mesures");
    expect(String(meta.description)).toContain("programmes des candidats");
  });

  it("parle des candidats officiels dès qu'une candidature est OFFICIAL", async () => {
    mockGetContext.mockResolvedValue(context({ hubPublishable: true }));
    mockGetField.mockResolvedValue([
      { status: "OFFICIAL" },
      { status: "OFFICIAL" },
      { status: "DECLARE" },
    ] as Awaited<ReturnType<typeof getHubCandidacyField>>);
    const meta = await generateMetadata();
    expect(String(meta.title)).toBe("Présidentielle 2027 : programmes des 2 candidats officiels");
  });

  it("noindex quand le hub n'est pas encore publiable", async () => {
    mockGetContext.mockResolvedValue(context({ hubPublishable: false }));
    const meta = await generateMetadata();
    expect(meta.robots).toEqual({ index: false, follow: true });
  });

  it("indexable une fois le hub publiable", async () => {
    mockGetContext.mockResolvedValue(context({ hubPublishable: true }));
    const meta = await generateMetadata();
    expect(meta.robots).toBeUndefined();
  });

  it("noindex quand l'élection n'existe pas", async () => {
    mockGetContext.mockResolvedValue(null);
    const meta = await generateMetadata();
    expect(meta.robots).toEqual({ index: false, follow: true });
  });

  it("canonical pointe vers l'URL du hub", async () => {
    mockGetContext.mockResolvedValue(context({ hubPublishable: true }));
    const meta = await generateMetadata();
    expect(meta.alternates?.canonical).toBe("/elections/presidentielle-2027");
  });
});
