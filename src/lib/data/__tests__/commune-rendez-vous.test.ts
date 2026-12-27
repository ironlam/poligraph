import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ findMany: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));

vi.mock("next/cache", () => ({ cacheTag: h.cacheTag, cacheLife: h.cacheLife }));
vi.mock("@/lib/db", () => ({ db: { territoireEvenement: { findMany: h.findMany } } }));

import {
  blocRendezVousCommune,
  getRendezVousCommune,
  RENDEZ_VOUS_COMMUNE_LUS,
  type RendezVousDeCommune,
} from "@/lib/data/commune-rendez-vous";
import { getFilTerritoire } from "@/lib/data/territoire-fil";

const ANNONCE = "https://www.exemple-campagne.fr/agenda/amiens";
const row = (date: string, over: Record<string, unknown> = {}) => ({
  id: `ev-${date}`,
  type: "RENDEZ_VOUS_CANDIDAT",
  occurredOn: new Date(`${date}T00:00:00Z`),
  payload: { nom: "Jeanne Exemple", forme: "MEETING", lieu: "Amiens", confirme: false },
  territoryCode: "80021",
  sourceLabel: "Site de campagne de Jeanne Exemple",
  sourceUrl: ANNONCE,
  candidacy: {
    politician: { slug: "jeanne-exemple", lastName: "Exemple", fullName: "Jeanne Exemple" },
  },
  ...over,
});
const rdv = (date: string, prenom = "Jeanne", nomDeFamille = "Exemple"): RendezVousDeCommune => ({
  id: `${date}-${prenom}-${nomDeFamille}`,
  date,
  forme: "MEETING",
  confirme: false,
  commune: { nom: "x", href: "/x" },
  annonceUrl: ANNONCE,
  presseUrl: null,
  candidat: { nom: `${prenom} ${nomDeFamille}`, nomDeFamille, href: null },
});

beforeEach(() => vi.clearAllMocks());

describe("blocRendezVousCommune", () => {
  it("trie par date, puis par nom de famille à date égale", () => {
    const bloc = blocRendezVousCommune(
      [
        rdv("2027-01-24", "Zoé", "Écart"),
        rdv("2027-01-24", "Anne", "Zola"),
        rdv("2027-01-24", "Paul", "Durand"),
        rdv("2027-01-09", "Yves", "Zidane"),
      ],
      "2026-12-27"
    )!;
    expect(bloc.cartes.map((r) => r.candidat?.nom)).toEqual([
      "Yves Zidane",
      "Paul Durand",
      "Zoé Écart",
      "Anne Zola",
    ]);
  });

  it("montre cinq lignes, garde les autres pour le repli et compte le tout", () => {
    const jours = ["07", "06", "05", "04", "03", "02", "01"];
    const bloc = blocRendezVousCommune(
      jours.map((j) => rdv(`2027-02-${j}`)),
      "2026-12-27"
    )!;
    expect(bloc.cartes.map((r) => r.date.slice(-2))).toEqual(["01", "02", "03", "04", "05"]);
    expect(bloc.suite!.map((r) => r.date.slice(-2))).toEqual(["06", "07"]);
    expect(bloc.totalAVenir).toBe(7);
  });

  it("rend null sans rendez-vous à venir, passés compris", () => {
    expect(blocRendezVousCommune([], "2026-12-27")).toBeNull();
    expect(blocRendezVousCommune([rdv("2026-12-26")], "2026-12-27")).toBeNull();
  });
});

describe("getRendezVousCommune", () => {
  it("lit une fois, borné, sous le seul tag de la commune, sans date dans la requête", async () => {
    h.findMany.mockResolvedValue([]);
    expect(await getRendezVousCommune("29019", "2026-12-27")).toBeNull();
    expect(h.cacheLife).toHaveBeenCalledWith("synced");
    // The tag `traiterRendezVous` refreshes on a publication (see rendez-vous.test.ts).
    expect(h.cacheTag.mock.calls).toEqual([["territoire:29019"]]);
    const args = h.findMany.mock.calls[0]![0];
    expect(args.where).toEqual({
      territoryType: "COM",
      territoryCode: "29019",
      status: "PUBLISHED",
      type: "RENDEZ_VOUS_CANDIDAT",
    });
    expect(args.take).toBe(RENDEZ_VOUS_COMMUNE_LUS);
  });

  it("nomme le candidat, lie sa fiche, et ne lie rien sans personne rattachée", async () => {
    h.findMany.mockResolvedValue([
      row("2027-01-12"),
      row("2027-01-13", { candidacy: null }),
      row("2027-01-14", { payload: { nom: "illisible" } }),
    ]);
    const bloc = (await getRendezVousCommune("80021", "2026-12-27"))!;
    expect(bloc.cartes.map((r) => r.candidat)).toEqual([
      {
        nom: "Jeanne Exemple",
        nomDeFamille: "Exemple",
        href: "/elections/presidentielle-2027/candidats/jeanne-exemple",
      },
      { nom: "Jeanne Exemple", nomDeFamille: "Jeanne Exemple", href: null },
    ]);
  });

  it("garde l'article d'un rendez-vous du jour confirmé par la presse", async () => {
    const presseUrl = "https://www.lemonde.fr/politique/article/x.html";
    h.findMany.mockResolvedValue([
      row("2027-01-12", {
        payload: { nom: "J", forme: "MEETING", lieu: "Amiens", confirme: true, presseUrl },
      }),
    ]);
    const bloc = (await getRendezVousCommune("80021", "2027-01-12"))!;
    expect(bloc.cartes[0]).toMatchObject({ confirme: true, presseUrl, annonceUrl: ANNONCE });
  });

  it("ne met jamais un rendez-vous à la fois dans le bloc et dans le fil", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      h.findMany.mockResolvedValue([row("2027-01-12")]);
      const ou = async (instant: string) => {
        vi.setSystemTime(new Date(instant));
        return {
          bloc: (await getRendezVousCommune("80021"))?.cartes.length ?? 0,
          fil: (await getFilTerritoire("COM", "80021")).length,
        };
      };
      expect(await ou("2027-01-11T12:00:00Z")).toEqual({ bloc: 1, fil: 0 });
      expect(await ou("2027-01-12T00:00:00Z")).toEqual({ bloc: 1, fil: 0 });
      expect(await ou("2027-01-12T23:59:59Z")).toEqual({ bloc: 1, fil: 0 });
      expect(await ou("2027-01-13T00:00:00Z")).toEqual({ bloc: 0, fil: 1 });
    } finally {
      vi.useRealTimers();
    }
  });
});
