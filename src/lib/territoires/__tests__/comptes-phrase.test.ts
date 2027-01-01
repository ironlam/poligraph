import { describe, expect, it } from "vitest";
import { COMPTES_ABSENCE_WORDS, type CompteAgregatKey } from "@/config/territoire-comptes";
import type { CompteValeur, ComptesTerritoire } from "@/lib/data/territoire-comptes";
import {
  communeSeuleLigne,
  comptesPhrase,
  depensesRatios,
  formatEurosParHabitant,
  formatMontant,
  intercommunaliteSujet,
} from "@/lib/territoires/comptes-phrase";

const v = (value: number | null, over: Partial<CompteValeur> = {}): CompteValeur => ({
  value,
  state: value === null ? "NON_ETABLI" : "ETABLI",
  reason: null,
  scopeLabel: null,
  ...over,
});

// Brest, 2024, values of the OFGL (dépenses de fonctionnement).
function comptes(parHabitant: CompteValeur, montant: CompteValeur, y = 2024): ComptesTerritoire {
  const keys: CompteAgregatKey[] = [
    "depenses_fonctionnement",
    "frais_personnel",
    "depenses_equipement",
    "encours_dette",
    "epargne_brute",
  ];
  return {
    dernierExercice: y,
    agregats: keys.map((key) => ({
      key,
      serie: key === "depenses_fonctionnement" ? [{ exercice: y, parHabitant, montant }] : [],
    })),
    source: null,
  };
}

describe("gabarit des comptes d'une intercommunalité", () => {
  it("prend l'intercommunalité pour sujet", () => {
    // Brest Métropole, 2018, values of the OFGL.
    expect(comptesPhrase(comptes(v(1252.06), v(267267559.57), 2018), "EPCI")).toMatch(
      /^En 2018, l'intercommunalité a dépensé .+ par habitant pour son fonctionnement, soit .+ au total\.$/
    );
  });

  it("dit qu'elle n'existait pas encore, jamais zéro", () => {
    const formee = v(null, { reason: "INTERCOMMUNALITE_FORMEE_APRES" });
    expect(comptesPhrase(comptes(formee, formee, 2018), "EPCI")).toBe(
      COMPTES_ABSENCE_WORDS.INTERCOMMUNALITE_FORMEE_APRES
    );
  });
});

describe("gabarit des comptes de la collectivité", () => {
  it("dit les euros par habitant d'abord, le montant ensuite, l'exercice toujours", () => {
    expect(comptesPhrase(comptes(v(934.2919808), v(132888085.6)), "COM")).toBe(
      "En 2024, la commune a dépensé 934 € par habitant pour son fonctionnement, soit 132,9 millions d'euros au total."
    );
  });

  it("nomme la collectivité qui porte les comptes quand ce n'est pas le territoire", () => {
    const label = { scopeLabel: "Collectivité européenne d'Alsace" };
    expect(comptesPhrase(comptes(v(886.53, label), v(1732051827.97, label)), "DEP")).toBe(
      "En 2024, la Collectivité européenne d'Alsace a dépensé 887 € par habitant pour son fonctionnement, soit 1,73 milliard d'euros au total."
    );
  });

  it("dit le motif quand les comptes ne sont pas établis, jamais zéro", () => {
    const absent = v(null, { reason: "COLLECTIVITE_UNIQUE" });
    expect(comptesPhrase(comptes(absent, absent), "DEP")).toBe(
      COMPTES_ABSENCE_WORDS.COLLECTIVITE_UNIQUE
    );
  });

  it("garde le montant d'une commune sans habitant, sans chiffre par habitant", () => {
    expect(comptesPhrase(comptes(v(null, { reason: "POPULATION_NULLE" }), v(12500)), "COM")).toBe(
      "En 2024, la commune a dépensé 12 500 € pour son fonctionnement."
    );
  });

  it("ne dit rien tant que rien n'est publié", () => {
    expect(comptesPhrase({ dernierExercice: null, agregats: [], source: null }, "REG")).toBeNull();
  });

  it("n'affiche jamais « 0 € » par habitant pour un montant non nul", () => {
    // Indre, encours de dette 2025 : 1 514,04 € au total, 0,01 € par habitant.
    expect(formatEurosParHabitant(0.01)).toBe("moins de 1\u00a0€");
    expect(formatEurosParHabitant(0.49)).toBe("moins de 1\u00a0€");
    expect(formatEurosParHabitant(0.5)).toBe("1\u00a0€");
    expect(formatEurosParHabitant(0)).toBe("0\u00a0€");
    expect(formatEurosParHabitant(-0.3)).toBe("entre -1\u00a0€ et 0\u00a0€");
  });

  it("écrit les montants en français, signe compris, sans tiret long", () => {
    expect(formatMontant(606192.9)).toBe("606 193 €");
    expect(formatMontant(1_000_000)).toBe("1 million d'euros");
    expect(formatMontant(2_500_000)).toBe("2,5 millions d'euros");
    expect(formatMontant(1_570_377_998.73)).toBe("1,57 milliard d'euros");
    expect(formatMontant(-263_763)).toBe("-263 763 €");
    expect(formatEurosParHabitant(-12.4)).toBe("-12 €");
    for (const s of [formatMontant(-3e9), formatEurosParHabitant(-1)])
      expect(s).not.toMatch(/[—– ]/);
  });

  it("met les trois dépenses sur une échelle, la plus grande pleine", () => {
    expect(depensesRatios([934.29, 406.89, 135.71])).toEqual([1, 406.89 / 934.29, 135.71 / 934.29]);
    expect(depensesRatios([null, 10, 5])).toEqual([null, 1, 0.5]);
    expect(depensesRatios([null, null, null])).toEqual([null, null, null]);
  });

  it("n'emploie aucun mot d'appréciation dans les textes affichés", () => {
    const texts = [
      ...Object.values(COMPTES_ABSENCE_WORDS),
      comptesPhrase(comptes(v(934), v(1)), "REG") as string,
    ];
    for (const t of texts) {
      expect(t).not.toMatch(/élevé|faible|endetté|bonne gestion|mauvais|lourd|excessi|[—–]/i);
    }
  });
});

describe("ligne de la commune seule", () => {
  it("ne dit rien sans intercommunalité", () => {
    expect(communeSeuleLigne([])).toBeNull();
  });

  it("nomme l'intercommunalité sans article quand son nom commence par un lieu", () => {
    expect(communeSeuleLigne(["Brest Métropole"])).toBe(
      "Ces comptes sont ceux de la commune seule. Brest Métropole tient ses propres comptes, qui ne figurent pas ici."
    );
  });

  it("élide l'article devant une voyelle et le garde devant une consonne", () => {
    expect(intercommunaliteSujet("Eurométropole de Strasbourg")).toBe(
      "L'Eurométropole de Strasbourg"
    );
    expect(intercommunaliteSujet("Agglomération du Grand Longwy")).toBe(
      "L'Agglomération du Grand Longwy"
    );
    expect(intercommunaliteSujet("Métropole d'Aix-Marseille-Provence")).toBe(
      "La Métropole d'Aix-Marseille-Provence"
    );
    expect(intercommunaliteSujet("Communauté de communes du Pays d'Iroise")).toBe(
      "La Communauté de communes du Pays d'Iroise"
    );
    expect(intercommunaliteSujet("Est Ensemble")).toBe("Est Ensemble");
  });

  it("accorde au pluriel quand la commune appartient aussi à un territoire du Grand Paris", () => {
    expect(communeSeuleLigne(["Métropole du Grand Paris", "Grand Paris Seine Ouest"])).toBe(
      "Ces comptes sont ceux de la commune seule. La Métropole du Grand Paris et Grand Paris Seine Ouest tiennent leurs propres comptes, qui ne figurent pas ici."
    );
    expect(communeSeuleLigne(["Est Ensemble", "Métropole du Grand Paris"])).toContain(
      "Est Ensemble et la Métropole du Grand Paris tiennent"
    );
  });
});
