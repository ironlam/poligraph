import { describe, expect, it } from "vitest";
import { PARTY_SEARCH_ALIASES } from "@/config/party-search-aliases";
import { normalizePartyQuery, partySlugsForAlias } from "../party-query";

describe("normalizePartyQuery", () => {
  it("corrige « partie » en « parti » et plie accents et casse", () => {
    expect(normalizePartyQuery("Partie Socialiste")).toBe("parti socialiste");
    expect(normalizePartyQuery("Reconquête !")).toBe("reconquete");
  });
});

describe("partySlugsForAlias", () => {
  it("retrouve un parti par un nom usuel ou un ancien nom", () => {
    expect(partySlugsForAlias("En Marche")).toEqual(["renaissance"]);
    expect(partySlugsForAlias("FN")).toEqual(["rassemblement-national"]);
    expect(partySlugsForAlias("insoumis")).toEqual(["la-france-insoumise"]);
  });

  it("ne compare que des noms entiers", () => {
    expect(partySlugsForAlias("fibre")).toEqual([]);
    expect(partySlugsForAlias("en")).toEqual([]);
  });

  it("chaque alias est déjà sous forme normalisée", () => {
    for (const aliases of Object.values(PARTY_SEARCH_ALIASES)) {
      for (const alias of aliases) expect(normalizePartyQuery(alias)).toBe(alias);
    }
  });
});
