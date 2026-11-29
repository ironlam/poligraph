import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const { findMany, queryRaw } = vi.hoisted(() => ({
  findMany: vi.fn().mockResolvedValue([]),
  queryRaw: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/db", () => ({ db: { politician: { findMany }, $queryRaw: queryRaw } }));

import { GET } from "./route";

const context = { params: Promise.resolve({}) };

describe("GET recherche de personnalités", () => {
  it("ne met pas en cache une réponse de recherche nominative", async () => {
    const response = await GET(
      new NextRequest("https://poligraph.fr/api/search/politicians?q=S%C3%A9gol%C3%A8ne%20Royal"),
      context
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});

describe("GET recherche de personnalités, ordre", () => {
  it("garde l'ordre de pertinence de la recherche de noms", async () => {
    queryRaw.mockResolvedValueOnce([{ id: "julien" }, { id: "francois" }]);
    findMany.mockResolvedValueOnce([
      {
        id: "francois",
        fullName: "François Odoul",
        slug: "francois-odoul",
        photoUrl: null,
        currentParty: null,
        mandates: [],
      },
      {
        id: "julien",
        fullName: "Julien Odoul",
        slug: "julien-odoul",
        photoUrl: null,
        currentParty: null,
        mandates: [],
      },
    ]);

    const response = await GET(
      new NextRequest("https://poligraph.fr/api/search/politicians?q=odoul"),
      context
    );
    const body = (await response.json()) as Array<{ slug: string }>;

    expect(body.map((p) => p.slug)).toEqual(["julien-odoul", "francois-odoul"]);
  });
});
