import { describe, expect, it } from "vitest";
import { rattachementVue } from "../maire-rattachement";
import { BLOCS_AXE, NUANCES_LISTES_2026 } from "@/config/nuances-municipales-2026";

const liste = (nuanceCode: string | null, enTete = true) => ({
  listName: "Yerres comme nous l'aimons",
  enTete,
  nuanceCode,
});
const DLF = { name: "Debout la France", shortName: "DLF", slug: "debout-la-france" };

describe("rattachementVue", () => {
  it("ne montre rien sans parti ni liste", () => {
    expect(rattachementVue(null, 30_000)).toBeNull();
    expect(rattachementVue({ parti: null, liste2026: null }, 30_000)).toBeNull();
  });

  it("donne le libellé officiel et le bloc d'une nuance de la grille 2026", () => {
    const vue = rattachementVue({ parti: DLF, liste2026: liste("LDSV") }, 28_000);
    expect(vue?.parti).toEqual(DLF);
    expect(vue?.liste?.nuance).toEqual({
      code: "LDSV",
      libelle: "Droite souverainiste",
      bloc: "DTE",
      surAxe: true,
    });
    expect(vue?.liste?.sousSeuil).toBe(false);
  });

  it("sort les listes divers et régionalistes de l'axe gauche-droite", () => {
    expect(
      rattachementVue({ parti: null, liste2026: liste("LDIV") }, 9_000)?.liste?.nuance
    ).toMatchObject({ bloc: "DIV", surAxe: false });
    expect(
      rattachementVue({ parti: null, liste2026: liste("LREG") }, 9_000)?.liste?.nuance
    ).toMatchObject({ bloc: "DIV", surAxe: false });
  });

  it("n'invente aucune nuance pour un code hors de la grille, ni pour un sigle de parti", () => {
    for (const code of ["NFP", "LO", "DVD", "XYZ"]) {
      expect(
        rattachementVue({ parti: null, liste2026: liste(code) }, 9_000)?.liste?.nuance
      ).toBeNull();
    }
  });

  it("explique l'absence de nuance sous 3 500 habitants, et seulement là", () => {
    expect(rattachementVue({ parti: null, liste2026: liste(null) }, 800)?.liste?.sousSeuil).toBe(
      true
    );
    expect(rattachementVue({ parti: null, liste2026: liste(null) }, 3_500)?.liste?.sousSeuil).toBe(
      false
    );
    expect(rattachementVue({ parti: null, liste2026: liste(null) }, null)?.liste?.sousSeuil).toBe(
      false
    );
  });
});

describe("grille des nuances de listes 2026", () => {
  it("compte les 25 nuances de l'annexe 2, chacune rangée dans un bloc", () => {
    expect(Object.keys(NUANCES_LISTES_2026)).toHaveLength(25);
  });

  it("range LFI à l'extrême gauche et LUDR à l'extrême droite, comme l'annexe 3", () => {
    expect(NUANCES_LISTES_2026.LFI?.bloc).toBe("EXG");
    expect(NUANCES_LISTES_2026.LUDR?.bloc).toBe("EXD");
  });

  it("garde l'axe dans l'ordre de la circulaire, sans le bloc divers", () => {
    expect(BLOCS_AXE).toEqual(["EXG", "GAU", "CENT", "DTE", "EXD"]);
  });
});
