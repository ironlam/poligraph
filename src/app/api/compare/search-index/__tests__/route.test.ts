import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  politicianFindMany: vi.fn(),
  partyFindMany: vi.fn(),
  groupFindMany: vi.fn(),
}));

vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    politician: { findMany: mocks.politicianFindMany },
    party: { findMany: mocks.partyFindMany },
    parliamentaryGroup: { findMany: mocks.groupFindMany },
  },
}));

import { GET } from "@/app/api/compare/search-index/route";

const context = { params: Promise.resolve({}) };
const call = (query: string) =>
  GET(new NextRequest(`https://poligraph.fr/api/compare/search-index${query}`), context);

describe("GET /api/compare/search-index", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.politicianFindMany.mockResolvedValue([]);
    mocks.partyFindMany.mockResolvedValue([]);
    mocks.groupFindMany.mockResolvedValue([]);
  });

  it("refuse une requête sans catégorie : plus d'index complet des fiches", async () => {
    const res = await call("");
    expect(res.status).toBe(400);
    expect(mocks.politicianFindMany).not.toHaveBeenCalled();
  });

  it("ne lit que les mandats en cours du type de la catégorie, et met la réponse en cache CDN", async () => {
    mocks.politicianFindMany.mockResolvedValue([
      {
        slug: "a-b",
        fullName: "A B",
        photoUrl: null,
        currentParty: { shortName: "X", color: "#000" },
        mandates: [{ type: "SENATEUR" }],
      },
    ]);

    const res = await call("?cat=senateurs");

    expect(res.headers.get("Cache-Control")).toContain("s-maxage=");
    const where = mocks.politicianFindMany.mock.calls[0]![0].where;
    expect(where.mandates).toEqual({ some: { isCurrent: true, type: { in: ["SENATEUR"] } } });
    expect(where.publicationStatus).toBe("PUBLISHED");
    expect(await res.json()).toEqual({
      category: "senateurs",
      politicians: [
        {
          slug: "a-b",
          fullName: "A B",
          photoUrl: null,
          partyShortName: "X",
          partyColor: "#000",
          mandateType: "SENATEUR",
        },
      ],
    });
    expect(mocks.partyFindMany).not.toHaveBeenCalled();
  });

  it("utilise l'id d'un parti sans slug, que l'aperçu sait résoudre", async () => {
    mocks.partyFindMany.mockResolvedValue([
      {
        id: "p1",
        slug: null,
        name: "Parti",
        shortName: "P",
        color: null,
        logoUrl: null,
        _count: { politicians: 3 },
      },
    ]);
    const body = await (await call("?cat=partis")).json();
    expect(body.parties[0].slug).toBe("p1");
    expect(mocks.politicianFindMany).not.toHaveBeenCalled();
  });
});
