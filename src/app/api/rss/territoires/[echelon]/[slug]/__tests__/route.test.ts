import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ getFluxTerritoire: vi.fn() }));

vi.mock("@/lib/data/territoire-fil", () => ({ getFluxTerritoire: h.getFluxTerritoire }));

import { GET } from "../route";

const call = (echelon: string, slug: string) =>
  GET({ method: "GET", url: "https://poligraph.fr/x" } as NextRequest, {
    params: Promise.resolve({ echelon, slug }),
  });

beforeEach(() => vi.clearAllMocks());

describe("GET /api/rss/territoires/[echelon]/[slug]", () => {
  it("sert le flux du département demandé, et de lui seul", async () => {
    h.getFluxTerritoire.mockResolvedValueOnce([
      {
        id: "ev-1",
        date: "2026-09-27",
        evenement: {
          type: "ELECTION_SENATEURS",
          electionSlug: "senatoriales-2026",
          electionLabel: "Sénatoriales 2026",
          sieges: 4,
        },
        source: { label: "Ministère de l'Intérieur", url: "https://www.interieur.gouv.fr/r" },
      },
    ]);
    const response = await call("departements", "finistere");

    expect(h.getFluxTerritoire).toHaveBeenCalledExactlyOnceWith("DEP", "29");
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/rss+xml; charset=utf-8");
    const xml = await response.text();
    expect(xml).toContain("<title>Poligraph : Finistère (29)</title>");
    expect(xml).toContain("<link>https://poligraph.fr/territoires/departements/finistere</link>");
    expect(xml).toContain('href="https://poligraph.fr/api/rss/territoires/departements/finistere"');
    expect(xml).toContain("<title>Sénatoriales 2026 : 4 sièges pourvus.</title>");
    expect(xml).toContain("<link>https://www.interieur.gouv.fr/r</link>");
    expect(xml).toContain("<pubDate>Sun, 27 Sep 2026 00:00:00 GMT</pubDate>");
  });

  it("sert un flux valide et vide tant que rien n'est publié", async () => {
    h.getFluxTerritoire.mockResolvedValueOnce([]);
    const response = await call("regions", "bretagne");
    expect(h.getFluxTerritoire).toHaveBeenCalledExactlyOnceWith("REG", "53");
    const xml = await response.text();
    expect(xml).toContain("<title>Poligraph : Bretagne</title>");
    expect(xml).not.toContain("<item>");
  });

  it("répond 404 sans lire la base pour un territoire inconnu", async () => {
    for (const [echelon, slug] of [
      ["departements", "nulle-part"],
      ["communes", "brest-29019"],
    ] as const) {
      expect((await call(echelon, slug)).status).toBe(404);
    }
    expect(h.getFluxTerritoire).not.toHaveBeenCalled();
  });
});
