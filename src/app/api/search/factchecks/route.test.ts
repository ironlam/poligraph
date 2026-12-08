import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const { search } = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/lib/data/factchecks", () => ({ searchFactcheckSuggestions: search }));
import { GET } from "./route";

const get = (params: Record<string, string>) =>
  GET(
    new NextRequest(`https://poligraph.fr/api/search/factchecks?${new URLSearchParams(params)}`),
    { params: Promise.resolve({}) }
  );

describe("GET /api/search/factchecks", () => {
  beforeEach(() => search.mockReset().mockResolvedValue({ people: [], factChecks: [] }));

  it("borne la saisie, transmet les seuls filtres du listing et interdit la mise en cache", async () => {
    const res = await get({
      q: "é".repeat(150),
      source: "AFP Factuel",
      verdict: "faux",
      politician: "x".repeat(150),
      directOnly: "1",
      page: "3",
      publicationStatus: "DRAFT",
    });
    expect(search).toHaveBeenCalledWith("é".repeat(100), {
      source: "AFP Factuel",
      verdict: "faux",
      politicianSlug: "x".repeat(100),
      directOnly: true,
    });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.status).toBe(200);
  });

  it("n'active aucun filtre absent ou mal formé", async () => {
    await get({ q: "retraite", directOnly: "true" });
    expect(search).toHaveBeenCalledWith("retraite", {
      source: undefined,
      verdict: undefined,
      politicianSlug: undefined,
      directOnly: false,
    });
  });
});
