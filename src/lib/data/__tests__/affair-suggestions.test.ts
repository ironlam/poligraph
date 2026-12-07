import { beforeEach, describe, expect, it, vi } from "vitest";
import { searchAffairSuggestions } from "../affairs";

const mocks = vi.hoisted(() => ({
  people: vi.fn(),
  affairs: vi.fn(),
  cases: vi.fn(),
  affairIds: vi.fn(),
  caseIds: vi.fn(),
  directory: vi.fn(),
  names: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  db: {
    politician: { findMany: mocks.people },
    affair: { findMany: mocks.affairs },
    affairCase: { findMany: mocks.cases },
  },
}));
vi.mock("@/lib/search/scopes/affairs", () => ({
  affairIdsMatching: mocks.affairIds,
  affairCaseIdsMatching: mocks.caseIds,
}));
vi.mock("@/lib/data/affair-case", () => ({ getPublicAffairCases: mocks.directory }));

vi.mock("@/lib/search/politician-name", async (original) => ({
  ...(await original<typeof import("@/lib/search/politician-name")>()),
  searchPoliticianIdsByName: mocks.names,
}));
const affairCall = () => mocks.affairs.mock.calls.find(([query]) => query.select.title)?.[0];

describe("searchAffairSuggestions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.people.mockResolvedValue([]);
    mocks.names.mockResolvedValue({ ids: [], matchKind: "exact" });
    mocks.affairs.mockResolvedValue([]);
    mocks.cases.mockResolvedValue([]);
    mocks.affairIds.mockResolvedValue(["a1"]);
    mocks.caseIds.mockResolvedValue(["c1"]);
    mocks.directory.mockResolvedValue([
      { slug: "commun", title: "Procédure commune", publicFicheCount: 2 },
    ]);
  });

  it.each(["", "a", "!!!"])("ne lit aucune donnée pour %j", async (q) => {
    expect(await searchAffairSuggestions(q, {})).toEqual({ people: [], affairs: [], dossiers: [] });
    for (const mock of Object.values(mocks)) expect(mock).not.toHaveBeenCalled();
  });

  it("borne les résultats et applique publication, rôle, certitude, catégorie et parti à toutes les familles", async () => {
    await searchAffairSuggestions("bompard", {
      parti: "lfi",
      certainty: "ETABLI",
      category: "AUTRE",
    });
    const where = affairCall().where;
    expect(where).toMatchObject({
      publicationStatus: "PUBLISHED",
      politician: { publicationStatus: "PUBLISHED" },
      involvement: { in: ["DIRECT", "INDIRECT", "MENTIONED_ONLY"] },
      id: { in: ["a1"] },
      status: { in: ["CONDAMNATION_DEFINITIVE"] },
      category: { in: ["AUTRE"] },
      partyAtTime: { slug: "lfi" },
    });
    expect(mocks.affairs.mock.calls[0]![0]).toMatchObject({
      select: { politicianId: true },
      where: {
        publicationStatus: "PUBLISHED",
        politician: { publicationStatus: "PUBLISHED" },
        partyAtTime: { slug: "lfi" },
        status: { in: ["CONDAMNATION_DEFINITIVE"] },
      },
    });
    expect(mocks.names).toHaveBeenCalledWith("bompard", { limit: 3, candidateIds: [] });
    expect(affairCall().take).toBe(4);
    const dossierQuery = mocks.cases.mock.calls[0]![0];
    expect(dossierQuery.take).toBe(3);
    expect(dossierQuery.where.slug).toEqual({ in: ["commun"] });
    expect(dossierQuery.where.OR).toEqual([{ id: { in: ["c1"] } }, { affairs: { some: where } }]);
    expect(dossierQuery.where.affairs.some).toMatchObject({
      publicationStatus: "PUBLISHED",
      politician: { publicationStatus: "PUBLISHED" },
      partyAtTime: { slug: "lfi" },
      status: { in: ["CONDAMNATION_DEFINITIVE"] },
    });
  });

  it("ne transforme pas une victime en condamnée et ne renvoie ni description ni peine", async () => {
    mocks.affairs.mockResolvedValue([
      {
        slug: "victime",
        title: "Plainte documentée",
        status: "CONDAMNATION_DEFINITIVE",
        involvement: "VICTIM",
        jurisdictionOrder: "PENAL",
        politician: { fullName: "Personne citée", civility: null, deathDate: null },
      },
    ]);
    const result = await searchAffairSuggestions("personne", { mode: "victime" });
    expect(result.affairs).toEqual([
      {
        slug: "victime",
        title: "Plainte documentée",
        fullName: "Personne citée",
        situation: "Victime",
      },
    ]);
    expect(affairCall().where.involvement.in).toEqual(["VICTIM", "PLAINTIFF"]);
    expect(affairCall().where.category.in.length).toBeGreaterThan(0);
  });

  it("ignore les facettes invalides au lieu de produire une erreur Prisma", async () => {
    await searchAffairSuggestions("test", {
      supercat: "invalide",
      category: "invalide",
      certainty: "invalide",
      status: "invalide",
    });
    const where = affairCall().where;
    expect(where).not.toHaveProperty("category");
    expect(where).not.toHaveProperty("status");
  });
  it("cherche les noms avec la passe approchante après les filtres et avant la limite", async () => {
    mocks.affairIds.mockResolvedValue([]);
    mocks.affairs.mockImplementation(async (query) =>
      query.select.politicianId ? [{ politicianId: "eligible" }] : []
    );
    mocks.names.mockResolvedValue({ ids: ["eligible"], matchKind: "approximate" });
    mocks.people.mockResolvedValue([
      { id: "eligible", slug: "jean-luc-melenchon", fullName: "Jean-Luc Mélenchon" },
    ]);
    const result = await searchAffairSuggestions("melanchon", { parti: "lfi" });
    expect(mocks.names).toHaveBeenCalledWith("melanchon", { limit: 3, candidateIds: ["eligible"] });
    expect(result.people).toEqual([{ slug: "jean-luc-melenchon", fullName: "Jean-Luc Mélenchon" }]);
    expect(mocks.people.mock.calls[0]![0].where).toEqual({
      publicationStatus: "PUBLISHED",
      id: { in: ["eligible"] },
    });
  });

  it("garde la personne sélectionnée dans les filtres des trois familles", async () => {
    await searchAffairSuggestions("perquisition", { personne: "manuel-bompard" });
    expect(affairCall().where.politician).toEqual({
      publicationStatus: "PUBLISHED",
      slug: "manuel-bompard",
    });
    expect(mocks.cases.mock.calls[0]![0].where.affairs.some.politician.slug).toBe("manuel-bompard");
  });
});
