import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const { search } = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/lib/data/declarations", () => ({ searchDeclarationSuggestions: search }));
import { GET } from "./route";

const call = (params: Record<string, string>) =>
  GET(
    new NextRequest(`https://poligraph.fr/api/search/declarations?${new URLSearchParams(params)}`),
    { params: Promise.resolve({}) }
  );

describe("GET /api/search/declarations", () => {
  beforeEach(() => search.mockReset().mockResolvedValue([]));

  it("borne la saisie, ne transmet que le parti et interdit la mise en cache", async () => {
    const res = await call({ q: "é".repeat(150), party: "p1", sort: "income", page: "2" });
    expect(search).toHaveBeenCalledWith("é".repeat(100), "p1");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ people: [] });
  });

  it("sans parti, n'applique aucun filtre", async () => {
    await call({ q: "dupont" });
    expect(search).toHaveBeenCalledWith("dupont", undefined);
  });
});
