import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const { search } = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/lib/data/affairs", () => ({ searchAffairSuggestions: search }));
import { GET } from "./route";

describe("GET /api/search/affaires", () => {
  beforeEach(() => search.mockReset().mockResolvedValue({ people: [], affairs: [], dossiers: [] }));
  it("borne la saisie, transmet les seuls filtres admis et interdit la mise en cache", async () => {
    const params = new URLSearchParams({
      q: "é".repeat(150),
      mode: "victime",
      parti: "lfi",
      page: "3",
      publicationStatus: "DRAFT",
    });
    const res = await GET(new NextRequest(`https://poligraph.fr/api/search/affaires?${params}`), {
      params: Promise.resolve({}),
    });
    expect(search).toHaveBeenCalledWith("é".repeat(100), {
      mode: "victime",
      parti: "lfi",
      certainty: "",
      supercat: "",
      category: "",
      status: "",
      personne: "",
    });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.status).toBe(200);
  });
});
