import { describe, expect, it } from "vitest";
import { nuanceAffichee2026, nuanceLabel } from "../nuances-municipales-2026";

describe("nuanceAffichee2026", () => {
  it("donne le code officiel et sa signification dans la grille", () => {
    expect(nuanceAffichee2026(" LUG ")).toEqual({ code: "LUG", libelle: "Union de la gauche" });
  });

  it("ne traduit jamais un sigle de parti ni un code inconnu", () => {
    for (const code of ["NFP", "LO", "RN", "XYZ", "", null, undefined]) {
      expect(nuanceAffichee2026(code)).toBeNull();
    }
  });
});

describe("nuanceLabel", () => {
  it("nomme un code de la grille par sa signification et garde tel quel un autre libellé", () => {
    expect(nuanceLabel("LEXD")).toBe("Extrême droite");
    expect(nuanceLabel("NFP")).toBe("NFP");
    expect(nuanceLabel(null)).toBeNull();
  });
});
