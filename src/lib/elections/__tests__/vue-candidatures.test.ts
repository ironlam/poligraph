import { describe, expect, it } from "vitest";
import {
  CANDIDACIES_LIST_MAX,
  sansResultatsNationaux,
  vueCandidatures,
} from "@/lib/elections/vue-candidatures";

describe("vueCandidatures", () => {
  it("ne montre aucune liste coupée : au-delà du plafond, seul le total est donné", () => {
    // 7 893 departmental pairs once showed as "500 candidats".
    expect(vueCandidatures("departementales-2021", 7893).liste).toBe(false);
    expect(vueCandidatures("legislatives-2024", 4009).liste).toBe(false);
    expect(vueCandidatures("regionales-2021", 155).liste).toBe(true);
    expect(vueCandidatures("x", CANDIDACIES_LIST_MAX).liste).toBe(true);
    expect(vueCandidatures("x", CANDIDACIES_LIST_MAX + 1).liste).toBe(false);
  });

  it("garde le plafond égal au take: 500 littéral de la page nationale", () => {
    // The read-bounds guard only accepts a literal there: both must move together.
    expect(CANDIDACIES_LIST_MAX).toBe(500);
  });

  it("reconnaît les quatre scrutins dont les élus ne sont pas importés", () => {
    for (const slug of [
      "europeennes-2024",
      "legislatives-2024",
      "regionales-2021",
      "departementales-2021",
    ]) {
      expect(vueCandidatures(slug, 1).resultatsAgreges).toBe(true);
    }
    expect(vueCandidatures("presidentielle-2022", 12).resultatsAgreges).toBe(false);
  });
});

describe("sansResultatsNationaux", () => {
  it("annonce les résultats seulement tant que le scrutin est en cours", () => {
    for (const status of ["ROUND_1", "BETWEEN_ROUNDS", "ROUND_2"] as const) {
      expect(sansResultatsNationaux(status, true)).toEqual({
        texte: "Les résultats seront disponibles après le scrutin.",
        versCommunes: false,
      });
    }
  });

  it("ne dit plus « après le scrutin » d'un scrutin terminé, et renvoie aux communes", () => {
    // regionales-2021 said it in production, five years after the ballot.
    const r = sansResultatsNationaux("COMPLETED", true);
    expect(r.texte).not.toContain("après le scrutin");
    expect(r.texte).toContain("ne sont pas repris sur cette page");
    expect(r.texte).toContain("chaque commune");
    expect(r.versCommunes).toBe(true);
  });

  it("ne promet aucune page de commune quand les résultats ne sont pas importés par commune", () => {
    const r = sansResultatsNationaux("COMPLETED", false);
    expect(r.texte).toBe(
      "Les résultats nationaux de ce scrutin ne sont pas repris sur cette page."
    );
    expect(r.versCommunes).toBe(false);
  });

  it("n'écrit ni chiffre ni tiret long", () => {
    for (const s of ["ROUND_1", "COMPLETED"] as const)
      for (const a of [true, false])
        expect(sansResultatsNationaux(s, a).texte).not.toMatch(/[0-9—–]/);
  });
});
