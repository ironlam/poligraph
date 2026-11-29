import { describe, expect, it } from "vitest";
import { CANDIDACIES_LIST_MAX, vueCandidatures } from "@/lib/elections/vue-candidatures";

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
