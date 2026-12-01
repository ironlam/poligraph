import { describe, expect, it, vi } from "vitest";

// `veille.ts` builds its client on import; the schema is all this file takes from it.
vi.mock("@/lib/db", () => ({ db: {} }));

import { VEILLE_PORTAILS, type FichePortail } from "@/config/veille-portails";
import { isVeilleSourceUrl } from "@/config/veille-sources";
import { evenementsDuPortail, lienDuJour, requetePortail } from "../seances-portail";
import { veilleBrouillonSchema } from "../veille";

const fiche = (territoire: string) => VEILLE_PORTAILS.find((f) => f.territoire === territoire)!;
const AUJOURDHUI = "2026-12-01";
const resume = (f: FichePortail, lignes: Array<Record<string, unknown>>) =>
  evenementsDuPortail(f, lignes, AUJOURDHUI).map((e) =>
    e.evenement.type === "BUDGET_ADOPTE"
      ? `${e.occurredOn} budget ${e.evenement.exercice}`
      : `${e.occurredOn} séance`
  );
const n = (jour: string, combien: number, objet = "Délibération") =>
  Array.from({ length: combien }, (_, i) => ({ delib_date: jour, delib_objet: `${objet} ${i}` }));

// Rows as the portals returned them on 2026-12-01, subjects shortened.
describe("evenementsDuPortail, sur des extraits réels", () => {
  it("Île-de-France : une séance par jour de conseil régional, le budget à sa date", () => {
    const lignes = [
      { date_decision: "2026-11-12T00:00:00+00:00", titre: "DIVERSES DISPOSITIONS FISCALES" },
      { date_decision: "2026-11-12T00:00:00+00:00", titre: "DÉCISION MODIFICATIVE 2026" },
      { date_decision: "2026-09-23T00:00:00+00:00", titre: "RAPPORT D'ACTIVITÉ" },
      { date_decision: "2025-12-16", titre: "BUDGET PRIMITIF POUR 2026" },
    ];
    expect(resume(fiche("REG:11"), lignes)).toEqual([
      "2025-12-16 séance",
      "2026-09-23 séance",
      "2026-11-12 séance",
      "2025-12-16 budget 2026",
    ]);
  });

  it("Centre-Val de Loire : le budget primitif n'est compté qu'une fois par exercice", () => {
    const objet = "Budget primitif pour l’exercice 2026";
    const lignes = [
      { delib_date: "2026-11-05", delib_objet: "Rapport Orientations Budgétaires 2027" },
      { delib_date: "2025-12-18", delib_objet: objet },
      { delib_date: "2025-12-18", delib_objet: `${objet} (annexe)` },
    ];
    expect(resume(fiche("REG:24"), lignes)).toEqual([
      "2025-12-18 séance",
      "2026-11-05 séance",
      "2025-12-18 budget 2026",
    ]);
  });

  it("Bretagne : un jour à un ou deux actes n'est pas une séance, deux jours de suite n'en font qu'une", () => {
    const lignes = [
      ...n("2026-10-15", 14),
      ...n("2026-10-14", 11),
      ...n("2026-10-08", 2, "Arrêté désignant les membres du Conseil portuaire"),
      ...n("2026-09-04", 2),
      ...n("2026-06-26", 5),
    ];
    expect(resume(fiche("REG:53"), lignes)).toEqual(["2026-06-26 séance", "2026-10-14 séance"]);
  });

  it("Bretagne : le budget prend la première date qui le nomme, pas celle d'une annexe", () => {
    const lignes = [
      { delib_date: "2026-02-13", delib_objet: "Budget primitif 2026 - Annexe comptable" },
      { delib_date: "2026-02-12", delib_objet: "Budget primitif 2026 - Délibération" },
      ...n("2026-02-12", 6),
    ];
    expect(resume(fiche("REG:53"), lignes)).toEqual([
      "2026-02-12 séance",
      "2026-02-12 budget 2026",
    ]);
  });

  it("ne recrée pas une séance ni un budget commencés avant la fenêtre", () => {
    const session = [...n("2026-10-15", 14), ...n("2026-10-14", 11)];
    const depuis = (jour: string) =>
      evenementsDuPortail(fiche("REG:53"), session, AUJOURDHUI, jour).map((e) => e.occurredOn);
    expect(depuis("2026-10-14")).toEqual(["2026-10-14"]);
    // The window now opens on the second day: the session is the one of the 14th, already known.
    expect(depuis("2026-10-15")).toEqual([]);

    const budget = [
      { delib_date: "2026-02-13", delib_objet: "Budget primitif 2026 - Annexe comptable" },
      { delib_date: "2026-02-12", delib_objet: "Budget primitif 2026 - Délibération" },
    ];
    expect(evenementsDuPortail(fiche("REG:53"), budget, AUJOURDHUI, "2026-02-13")).toEqual([]);
  });

  it("écarte une date illisible, une date future et un budget sans année", () => {
    const lignes = [
      { delib_date: null, delib_objet: "x" },
      { delib_date: "12/11/2026", delib_objet: "x" },
      { delib_date: "2027-01-15", delib_objet: "x" },
      { delib_date: "2026-11-05", delib_objet: "Budget primitif - Rapport" },
      { delib_date: "2026-11-05", delib_objet: "Orientations avant le budget primitif 2027" },
    ];
    expect(resume(fiche("REG:24"), lignes)).toEqual(["2026-11-05 séance"]);
  });
});

describe("fiches des portails", () => {
  it("produisent des brouillons que la route accepte, sur un lien admis pour leur territoire", () => {
    for (const f of VEILLE_PORTAILS) {
      const [type, code] = f.territoire.split(":") as ["REG" | "DEP", string];
      const [evenement] = evenementsDuPortail(
        f,
        n("2026-11-05", 6).map((l) => ({ [f.champs.date]: l.delib_date, [f.champs.objet]: "x" })),
        AUJOURDHUI
      );
      expect(veilleBrouillonSchema.safeParse(evenement).success, f.territoire).toBe(true);
      expect(isVeilleSourceUrl(evenement!.sourceUrl, type, code), f.territoire).toBe(true);
    }
  });

  it("n'écrivent dans la requête que des noms de champ simples et une valeur sans guillemet", () => {
    for (const f of VEILLE_PORTAILS) {
      for (const champ of [f.champs.date, f.champs.objet, f.seance.champ]) {
        expect(champ, f.territoire).toMatch(/^[a-z][a-z0-9_]*$/);
      }
      expect(f.seance.valeur, f.territoire).not.toMatch(/["'\\]/);
      expect(f.jeu, f.territoire).toMatch(/^[a-z0-9_-]+$/);
      expect(f.portail, f.territoire).toMatch(/^[a-z0-9.-]+$/);
    }
  });

  it("interrogent le portail de la fiche et donnent un lien propre à chaque jour", () => {
    const f = fiche("REG:24");
    const url = new URL(requetePortail(f, "2026-10-02", 100));
    expect(url.origin).toBe("https://data.centrevaldeloire.fr");
    expect(url.searchParams.get("where")).toBe(
      `type_session="Assemblée plénière" and delib_date>=date'2026-10-02'`
    );
    expect(url.searchParams.get("offset")).toBe("100");
    expect(lienDuJour(f, "2026-11-05")).toBe(
      "https://data.centrevaldeloire.fr/explore/dataset/deliberations-2021-2028-du-conseil-regional-centre-val-de-loire/table/?q=delib_date:2026-11-05"
    );
    expect(lienDuJour(f, "2026-11-05")).not.toBe(lienDuJour(f, "2026-06-25"));
  });
});
