import { describe, expect, it } from "vitest";
import { listeMaireVue } from "../maire-rattachement";
import { BLOCS_AXE, NUANCES_LISTES_2026 } from "@/config/nuances-municipales-2026";

const liste = (nuanceCode: string | null, enTete = true) => ({
  listName: "Yerres comme nous l'aimons",
  enTete,
  nuanceCode,
});

describe("listeMaireVue", () => {
  it("ne montre rien sans liste", () => {
    expect(listeMaireVue(null, 30_000)).toBeNull();
  });

  it("donne le libellé officiel et le bloc d'une nuance de la grille 2026", () => {
    const vue = listeMaireVue(liste("LDSV"), 28_000);
    expect(vue?.nuance).toEqual({
      code: "LDSV",
      libelle: "Droite souverainiste",
      bloc: "DTE",
      surAxe: true,
    });
    expect(vue?.sousSeuil).toBe(false);
  });

  it("sort les listes divers et régionalistes de l'axe gauche-droite", () => {
    expect(listeMaireVue(liste("LDIV"), 9_000)?.nuance).toMatchObject({
      bloc: "DIV",
      surAxe: false,
    });
    expect(listeMaireVue(liste("LREG"), 9_000)?.nuance).toMatchObject({
      bloc: "DIV",
      surAxe: false,
    });
  });

  it("n'invente aucune nuance pour un code hors de la grille, ni pour un sigle de parti", () => {
    for (const code of ["NFP", "LO", "DVD", "XYZ"]) {
      expect(listeMaireVue(liste(code), 9_000)?.nuance).toBeNull();
    }
  });

  it("rappelle la règle du seuil sous 3 500 habitants, et seulement là", () => {
    expect(listeMaireVue(liste(null), 800)?.sousSeuil).toBe(true);
    expect(listeMaireVue(liste(null), 3_500)?.sousSeuil).toBe(false);
    expect(listeMaireVue(liste(null), null)?.sousSeuil).toBe(false);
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
