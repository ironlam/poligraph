import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ people: vi.fn(), names: vi.fn() }));
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { politician: { findMany: mocks.people } } }));
vi.mock("@/lib/search/politician-name", async (original) => ({
  ...(await original<typeof import("@/lib/search/politician-name")>()),
  searchPoliticianIdsByName: mocks.names,
}));

import { searchDeclarationSuggestions } from "../declarations";

describe("searchDeclarationSuggestions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.people.mockResolvedValue([]);
    mocks.names.mockResolvedValue({ ids: [], matchKind: "exact" });
  });

  it.each(["", "a", "!!!"])("ne lit aucune donnée pour %j", async (q) => {
    expect(await searchDeclarationSuggestions(q)).toEqual([]);
    expect(mocks.people).not.toHaveBeenCalled();
    expect(mocks.names).not.toHaveBeenCalled();
  });

  it("ne cherche que parmi les fiches publiques ayant une déclaration encore publiée, dans le parti actif", async () => {
    mocks.people.mockResolvedValueOnce([{ id: "a" }, { id: "b" }]);
    await searchDeclarationSuggestions("dupont", "party-1");
    expect(mocks.people.mock.calls[0]![0].where).toEqual({
      publicationStatus: "PUBLISHED",
      declarations: { some: { unpublishedAt: null } },
      currentPartyId: "party-1",
    });
    expect(mocks.names).toHaveBeenCalledWith("dupont", { limit: 5, candidateIds: ["a", "b"] });
    // No match: nothing else is read.
    expect(mocks.people).toHaveBeenCalledTimes(1);
  });

  it("sans parti, ne filtre pas sur le parti", async () => {
    await searchDeclarationSuggestions("dupont");
    expect(mocks.people.mock.calls[0]![0].where).not.toHaveProperty("currentPartyId");
  });

  it("garde l'ordre de pertinence et date la dernière déclaration encore publiée", async () => {
    mocks.people.mockResolvedValueOnce([{ id: "a" }, { id: "b" }]).mockResolvedValueOnce([
      {
        id: "a",
        slug: "jean-dupont-var",
        fullName: "Jean Dupont",
        currentParty: null,
        declarations: [{ year: 2022 }],
      },
      {
        id: "b",
        slug: "jean-dupont-nord",
        fullName: "Jean Dupont",
        currentParty: { name: "Les Républicains", shortName: "LR" },
        declarations: [{ year: 2024 }],
      },
    ]);
    mocks.names.mockResolvedValueOnce({ ids: ["b", "a"], matchKind: "exact" });
    expect(await searchDeclarationSuggestions("dupont")).toEqual([
      { slug: "jean-dupont-nord", fullName: "Jean Dupont", party: "LR", latestYear: 2024 },
      { slug: "jean-dupont-var", fullName: "Jean Dupont", party: null, latestYear: 2022 },
    ]);
    const hydrate = mocks.people.mock.calls[1]![0];
    expect(hydrate.where).toEqual({ publicationStatus: "PUBLISHED", id: { in: ["b", "a"] } });
    expect(hydrate.select.declarations.where).toEqual({ unpublishedAt: null });
  });

  it("écarte une fiche dont les déclarations ont été retirées entre-temps", async () => {
    mocks.people
      .mockResolvedValueOnce([{ id: "a" }])
      .mockResolvedValueOnce([
        { id: "a", slug: "x", fullName: "X", currentParty: null, declarations: [] },
      ]);
    mocks.names.mockResolvedValueOnce({ ids: ["a"], matchKind: "exact" });
    expect(await searchDeclarationSuggestions("xx")).toEqual([]);
  });
});
