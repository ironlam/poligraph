import { beforeEach, describe, expect, it, vi } from "vitest";
import { searchFactcheckSuggestions } from "../factchecks";

const mocks = vi.hoisted(() => ({
  factChecks: vi.fn(),
  mentions: vi.fn(),
  people: vi.fn(),
  titleIds: vi.fn(),
  names: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  db: {
    factCheck: { findMany: mocks.factChecks },
    factCheckMention: { findMany: mocks.mentions },
    politician: { findMany: mocks.people },
  },
}));
vi.mock("@/lib/search/scopes/factchecks", () => ({ factCheckIdsMatching: mocks.titleIds }));
vi.mock("@/lib/search/politician-name", async (original) => ({
  ...(await original<typeof import("@/lib/search/politician-name")>()),
  searchPoliticianIdsByName: mocks.names,
}));
vi.mock("@/services/factcheck-stats", () => ({ factcheckStatsService: {} }));

const PUBLIC = {
  publicationStatus: "PUBLISHED",
  source: { in: expect.arrayContaining(["AFP Factuel"]) },
};

describe("searchFactcheckSuggestions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.titleIds.mockResolvedValue(["fc1"]);
    mocks.mentions.mockResolvedValue([{ politicianId: "p1" }, { politicianId: "p2" }]);
    mocks.names.mockResolvedValue({ ids: ["p2", "p1"], matchKind: "exact" });
    mocks.people.mockResolvedValue([
      { id: "p1", fullName: "Marine Le Pen", slug: "marine-le-pen", currentParty: null },
      {
        id: "p2",
        fullName: "Jean-Marie Le Pen",
        slug: "jean-marie-le-pen",
        currentParty: { shortName: null, name: "Front national" },
      },
    ]);
    mocks.factChecks.mockResolvedValue([
      {
        slug: "fc-1",
        title: "Le Pen &amp; l&#39;immigration",
        source: "AFP Factuel",
        publishedAt: new Date("2026-03-02T10:00:00Z"),
      },
    ]);
  });

  it.each(["", "a", "!!!"])("ne lit aucune donnée pour %j", async (q) => {
    expect(await searchFactcheckSuggestions(q, {})).toEqual({ people: [], factChecks: [] });
    for (const mock of Object.values(mocks)) expect(mock).not.toHaveBeenCalled();
  });

  it("borne les deux familles au périmètre public et aux filtres, sans verdict dans la réponse", async () => {
    const result = await searchFactcheckSuggestions("le pen", {
      source: "AFP Factuel",
      verdict: "faux",
    });
    const fcQuery = mocks.factChecks.mock.calls[0]![0];
    expect(fcQuery.take).toBe(5);
    expect(fcQuery.where).toMatchObject({
      AND: [PUBLIC, { source: "AFP Factuel" }],
      verdictRating: { in: ["FALSE", "MOSTLY_FALSE"] },
      id: { in: ["fc1"] },
      slug: { not: null },
    });
    expect(fcQuery.select).not.toHaveProperty("verdictRating");
    expect(fcQuery.select).not.toHaveProperty("verdict");

    const mentionQuery = mocks.mentions.mock.calls[0]![0];
    expect(mentionQuery.where).toEqual({
      politician: { publicationStatus: "PUBLISHED" },
      factCheck: {
        AND: [PUBLIC, { source: "AFP Factuel" }],
        verdictRating: { in: ["FALSE", "MOSTLY_FALSE"] },
        slug: { not: null },
      },
    });
    expect(mocks.names).toHaveBeenCalledWith("le pen", { limit: 3, candidateIds: ["p1", "p2"] });
    expect(mocks.people.mock.calls[0]![0].where).toMatchObject({
      publicationStatus: "PUBLISHED",
      id: { in: ["p2", "p1"] },
    });

    expect(result).toEqual({
      people: [
        { slug: "jean-marie-le-pen", fullName: "Jean-Marie Le Pen", party: "Front national" },
        { slug: "marine-le-pen", fullName: "Marine Le Pen", party: null },
      ],
      factChecks: [
        {
          slug: "fc-1",
          title: "Le Pen & l'immigration",
          source: "AFP Factuel",
          publishedAt: "2026-03-02T10:00:00.000Z",
        },
      ],
    });
  });

  it("ne propose avec « propos directs » que les auteurs de la déclaration", async () => {
    await searchFactcheckSuggestions("zemmour", { directOnly: true });
    const mentionQuery = mocks.mentions.mock.calls[0]![0];
    expect(mentionQuery.where.isClaimant).toBe(true);
    expect(mentionQuery.where.factCheck.claimant).toEqual({ not: null });
  });

  it("garde le filtre de personne sur les deux familles", async () => {
    await searchFactcheckSuggestions("retraite", { politicianSlug: "emmanuel-macron" });
    const scope = {
      mentions: {
        some: { politician: { slug: "emmanuel-macron", publicationStatus: "PUBLISHED" } },
      },
    };
    expect(mocks.factChecks.mock.calls[0]![0].where).toMatchObject(scope);
    expect(mocks.mentions.mock.calls[0]![0].where.factCheck).toMatchObject(scope);
  });

  it("ne cherche aucun nom sans personne éligible et aucune fiche sans titre correspondant", async () => {
    mocks.mentions.mockResolvedValue([]);
    mocks.names.mockResolvedValue({ ids: [], matchKind: "exact" });
    mocks.titleIds.mockResolvedValue([]);
    mocks.factChecks.mockResolvedValue([]);
    expect(await searchFactcheckSuggestions("inconnu", {})).toEqual({ people: [], factChecks: [] });
    expect(mocks.names).toHaveBeenCalledWith("inconnu", { limit: 3, candidateIds: [] });
    expect(mocks.people).not.toHaveBeenCalled();
    expect(mocks.factChecks.mock.calls[0]![0].where.id).toEqual({ in: [] });
  });
});
