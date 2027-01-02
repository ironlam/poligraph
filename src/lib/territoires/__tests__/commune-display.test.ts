import { describe, expect, it } from "vitest";
import {
  communeSousPageTitle,
  communeTitle,
  formatCirconscription,
  formatPct,
  formatPopulation,
  deputeNoun,
} from "../commune-display";
import { dossier, papeete, withMaire } from "@/app/territoires/communes/[code]/__tests__/fixtures";

describe("commune-display", () => {
  it("accorde l'ordinal de la circonscription", () => {
    expect(formatCirconscription(1)).toBe("1re circonscription");
    expect(formatCirconscription(3)).toBe("3e circonscription");
  });

  it("groupe les milliers avec une espace insécable que la police dessine", () => {
    expect(formatPopulation(230890)).toBe("230 890 habitants");
    expect(formatPopulation(1)).toBe("1 habitant");
    expect(formatPct(54.2)).toBe("54,2 %");
    expect(formatPct(1234.5)).toBe("1 234,5 %");
  });

  it("accorde la fonction à la civilité, sans deviner", () => {
    expect(deputeNoun("Mme")).toBe("députée");
    expect(deputeNoun("M.")).toBe("député");
    expect(deputeNoun(null)).toBeNull();
  });

  it("adapte le titre nominatif aux faits établis", () => {
    expect(communeTitle(dossier())).toBe(
      "Rennes (35) : maire Camille Exemple, élus et résultats 2026"
    );
    expect(communeTitle(withMaire("ABSENT"))).toBe("Rennes (35) : élus et résultats 2026");
    expect(communeTitle(papeete())).toBe("Papeete (987) : élus et informations publiques");
  });

  it("donne la nuance de la liste du maire, libellée comme nuance, à partir de 3 500 habitants", () => {
    const base = dossier();
    const avecListe = (population: number, nuanceCode: string | null) => ({
      ...base,
      population: { ...base.population, value: population },
      maire: {
        ...base.maire,
        liste2026: { listName: "Rennes ensemble", enTete: true, nuanceCode },
      },
    });
    expect(communeTitle(avecListe(230_890, "LDVG"))).toBe(
      "Rennes (35) : maire Camille Exemple (nuance Divers gauche), élus et résultats 2026"
    );
    // Under the threshold the ministry attributes no nuance: the name alone.
    expect(communeTitle(avecListe(3_000, "LDVG"))).toBe(
      "Rennes (35) : maire Camille Exemple, élus et résultats 2026"
    );
    // A code outside the grid is never guessed.
    expect(communeTitle(avecListe(230_890, "XXX"))).toBe(
      "Rennes (35) : maire Camille Exemple, élus et résultats 2026"
    );
  });

  it("garde la commune en tête du titre de chaque sous-page", () => {
    const identity = { name: "Poissy", department: { code: "78" } };
    expect(communeSousPageTitle(identity, "conseil")).toBe(
      "Poissy (78) : conseil municipal, séances et procès-verbaux"
    );
    expect(communeSousPageTitle(identity, "budget")).toMatch(/^Poissy \(78\) : /);
  });
});
