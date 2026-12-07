import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rows: vi.fn(), count: vi.fn(), person: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    affair: { findMany: mocks.rows, count: mocks.count },
    politician: { findFirst: mocks.person },
  },
}));
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
import { getAffairs, getAffairNeighborsList, getPublicAffairPersonMetadata } from "../affairs";

describe("filtre d’identité du listing des affaires", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rows.mockResolvedValue([]);
    mocks.count.mockResolvedValue(0);
    mocks.person.mockResolvedValue(null);
  });

  it("filtre les fiches et le total par l’identité plutôt que par une mention dans le texte", async () => {
    await getAffairs(
      undefined,
      undefined,
      "PROBITE",
      undefined,
      undefined,
      2,
      ["DIRECT", "INDIRECT", "MENTIONED_ONLY"],
      "lfi",
      undefined,
      "ETABLI",
      "manuel-bompard"
    );
    const where = mocks.rows.mock.calls[0]![0].where;
    expect(where).toMatchObject({
      politician: { slug: "manuel-bompard", publicationStatus: "PUBLISHED" },
      publicationStatus: "PUBLISHED",
      partyAtTime: { slug: "lfi" },
      status: { in: ["CONDAMNATION_DEFINITIVE"] },
    });
    // A third party's description mentioning the name cannot widen this predicate.
    expect(where).not.toHaveProperty("OR");
    expect(mocks.count).toHaveBeenCalledWith({ where });
    expect(mocks.rows.mock.calls[0]![0]).toMatchObject({ take: 20, skip: 20 });
    await getAffairNeighborsList({
      politicianSlug: "manuel-bompard",
      partySlug: "lfi",
      superCategory: "PROBITE",
      certainty: "ETABLI",
      involvements: ["DIRECT", "INDIRECT", "MENTIONED_ONLY"],
    });
    expect(mocks.rows.mock.calls[1]![0].where).toEqual(where);
  });

  it("ne lit le nom du filtre que pour une personne publiée", async () => {
    expect(await getPublicAffairPersonMetadata("inconnue")).toBeNull();
    expect(mocks.person).toHaveBeenCalledWith({
      where: { slug: "inconnue", publicationStatus: "PUBLISHED" },
      select: { fullName: true },
    });
  });
});
