import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const { search } = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/lib/data/scrutins", () => ({ searchScrutinSuggestions: search }));
import { GET } from "./route";

const get = (params: Record<string, string>) =>
  GET(new NextRequest(`https://poligraph.fr/api/search/votes?${new URLSearchParams(params)}`), {
    params: Promise.resolve({}),
  });

describe("GET /api/search/votes", () => {
  beforeEach(() => search.mockReset().mockResolvedValue({ scrutins: [] }));

  it("borne la saisie, transmet les seuls filtres du listing et interdit la mise en cache", async () => {
    const res = await get({
      q: "é".repeat(150),
      chamber: "SENAT",
      result: "ADOPTED",
      theme: "x".repeat(150),
      legislature: "17",
      type: "amendements",
      filter: "expliques",
      sort: "close",
      page: "3",
    });
    expect(search).toHaveBeenCalledWith("é".repeat(100), {
      chamber: "SENAT",
      result: "ADOPTED",
      theme: "x".repeat(100),
      legislature: 17,
      type: "amendements",
      explainedOnly: true,
    });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.status).toBe(200);
  });

  it("n'active aucun filtre absent ou mal formé", async () => {
    await get({ q: "retraite", legislature: "dix-septième", filter: "autre" });
    expect(search).toHaveBeenCalledWith("retraite", {
      chamber: undefined,
      result: undefined,
      theme: undefined,
      legislature: undefined,
      type: undefined,
      explainedOnly: false,
    });
  });
});
