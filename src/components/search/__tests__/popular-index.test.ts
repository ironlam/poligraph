import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isPopularIndexReady,
  loadPopularIndex,
  resetPopularIndexForTests,
  searchPopular,
} from "../popular-index";
import type { PopularPolitician } from "@/lib/search/popular-index-types";

function person(fullName: string, score: number): PopularPolitician {
  return {
    slug: fullName.toLowerCase().replace(/\s+/g, "-"),
    fullName,
    photoUrl: null,
    party: null,
    partyColor: null,
    mandate: null,
    hasProbityConviction: false,
    hasPoliticalFinancingConviction: false,
    score,
  };
}

const INDEX = [
  person("Jean-Luc Mélenchon", 900),
  person("Marine Le Pen", 950),
  person("Jean-Marie Le Pen", 700),
  person("Jordan Bardella", 920),
  person("Jean Lassalle", 500),
  person("Jean Dupont", 280),
  person("Édouard Philippe", 880),
  person("Ségolène Royal", 600),
];

function mockFetch(ok = true) {
  return vi.fn(async () => ({
    ok,
    status: ok ? 200 : 500,
    json: async () => ({ politicians: INDEX }),
  }));
}

describe("index local des personnes connues", () => {
  beforeEach(() => resetPopularIndexForTests());
  afterEach(() => vi.unstubAllGlobals());

  it("ne renvoie rien tant que l'index n'est pas chargé", () => {
    expect(searchPopular("bardella", 8)).toEqual([]);
  });

  it("trouve un nom sans accents, avec une faute, ou par son début", async () => {
    vi.stubGlobal("fetch", mockFetch());
    await expect(loadPopularIndex()).resolves.toBe(true);

    expect(searchPopular("melenchon", 8)[0]?.fullName).toBe("Jean-Luc Mélenchon");
    expect(searchPopular("melanchon", 8)[0]?.fullName).toBe("Jean-Luc Mélenchon");
    expect(searchPopular("edouard philipe", 8)[0]?.fullName).toBe("Édouard Philippe");
    expect(searchPopular("barde", 8)[0]?.fullName).toBe("Jordan Bardella");
  });

  it("exige tous les mots et classe les homonymes par notoriété", async () => {
    vi.stubGlobal("fetch", mockFetch());
    await loadPopularIndex();

    expect(searchPopular("le pen", 8).map((p) => p.fullName)).toEqual([
      "Marine Le Pen",
      "Jean-Marie Le Pen",
    ]);
    const jeanLuc = searchPopular("jean luc", 8).map((p) => p.fullName);
    expect(jeanLuc).toEqual(["Jean-Luc Mélenchon"]);
  });

  it("retombe sur le serveur seul si l'index ne se charge pas, puis réessaie", async () => {
    vi.stubGlobal("fetch", mockFetch(false));
    await expect(loadPopularIndex()).resolves.toBe(false);
    expect(isPopularIndexReady()).toBe(false);
    expect(searchPopular("bardella", 8)).toEqual([]);

    vi.stubGlobal("fetch", mockFetch());
    await expect(loadPopularIndex()).resolves.toBe(true);
    expect(searchPopular("bardella", 8)[0]?.fullName).toBe("Jordan Bardella");
  });
});
