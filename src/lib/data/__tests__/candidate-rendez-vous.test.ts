import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ findMany: vi.fn(), cacheTag: vi.fn() }));

vi.mock("next/cache", () => ({ cacheTag: h.cacheTag, cacheLife: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { territoireEvenement: { findMany: h.findMany } } }));

import {
  blocRendezVous,
  getRendezVousCandidat,
  type RendezVous,
} from "@/lib/data/candidate-rendez-vous";

const ANNONCE = "https://www.exemple-campagne.fr/agenda/le-havre";
const row = (date: string, over: Record<string, unknown> = {}) => ({
  id: `ev-${date}`,
  type: "RENDEZ_VOUS_CANDIDAT",
  occurredOn: new Date(`${date}T00:00:00Z`),
  payload: { nom: "Jean Exemple", forme: "MEETING", lieu: "Le Havre", confirme: false },
  territoryCode: "76351",
  sourceUrl: ANNONCE,
  ...over,
});
const rdv = (date: string): RendezVous => ({
  id: date,
  date,
  forme: "MEETING",
  confirme: false,
  commune: { nom: "x", href: "/x" },
  annonceUrl: ANNONCE,
  presseUrl: null,
});

beforeEach(() => vi.clearAllMocks());

describe("getRendezVousCandidat", () => {
  it("lit une fois, par la candidature, sans date dans la requête mise en cache", async () => {
    h.findMany.mockResolvedValue([]);
    expect(await getRendezVousCandidat("cand-1", "2026-12-02")).toBeNull();
    expect(h.cacheTag).toHaveBeenCalledWith("rendez-vous:cand-1");
    expect(h.findMany).toHaveBeenCalledOnce();
    const args = h.findMany.mock.calls[0]![0];
    expect(args.where).toEqual({
      candidacyId: "cand-1",
      status: "PUBLISHED",
      type: "RENDEZ_VOUS_CANDIDAT",
    });
    expect(args.take).toBeLessThanOrEqual(60);
  });

  it("bascule avec le jour demandé sur les mêmes lignes en cache", async () => {
    h.findMany.mockResolvedValue([row("2026-12-12"), row("2026-11-28")]);
    expect(await getRendezVousCandidat("cand-1", "2026-12-12")).toMatchObject({ aVenir: true });
    expect(await getRendezVousCandidat("cand-1", "2026-12-13")).toMatchObject({ aVenir: false });
  });

  it("garde à chaque rendez-vous sa commune, son annonce et son article", async () => {
    const presseUrl = "https://www.lemonde.fr/politique/article/x.html";
    const tenu = {
      nom: "Jean Exemple",
      forme: "MEETING",
      lieu: "Brest",
      confirme: true,
      presseUrl,
    };
    h.findMany.mockResolvedValue([
      row("2026-12-12"),
      row("2026-11-28", { territoryCode: "29019", payload: tenu, sourceUrl: `${ANNONCE}-2` }),
      row("2026-11-20", { payload: { nom: "illisible" } }),
    ]);
    const bloc = (await getRendezVousCandidat("cand-1", "2026-12-02"))!;
    expect(bloc.cartes[0]).toMatchObject({
      commune: { nom: "Le Havre (Seine-Maritime)", href: "/territoires/communes/le-havre-76351" },
      annonceUrl: ANNONCE,
      presseUrl: null,
    });
    expect(bloc.passes).toEqual([
      expect.objectContaining({
        confirme: true,
        commune: expect.objectContaining({ nom: "Brest (Finistère)" }),
        annonceUrl: `${ANNONCE}-2`,
        presseUrl,
      }),
    ]);
  });
});

describe("blocRendezVous", () => {
  const dates = (liste: RendezVous[]) => liste.map((r) => r.date);

  it("montre les trois plus proches à venir et replie cinq passés au plus", () => {
    const publies = [
      "2027-01-20",
      "2027-01-09",
      "2026-12-17",
      "2026-12-12",
      ...["28", "20", "14", "09", "05", "01"].map((j) => `2026-11-${j}`),
    ].map(rdv);
    const bloc = blocRendezVous(publies, "2026-12-12")!;
    expect(bloc).toMatchObject({ aVenir: true, totalAVenir: 4 });
    expect(dates(bloc.cartes)).toEqual(["2026-12-12", "2026-12-17", "2027-01-09"]);
    expect(dates(bloc.passes)).toEqual(["28", "20", "14", "09", "05"].map((j) => `2026-11-${j}`));
  });

  it("sans rien à venir, garde les trois derniers 60 jours puis disparaît", () => {
    const publies = ["2026-11-28", "2026-11-20", "2026-11-14", "2026-11-09"].map(rdv);
    const bloc = blocRendezVous(publies, "2026-12-02")!;
    expect(bloc).toMatchObject({ aVenir: false, totalAVenir: 0, passes: [] });
    expect(dates(bloc.cartes)).toEqual(["2026-11-28", "2026-11-20", "2026-11-14"]);
    expect(blocRendezVous(publies, "2027-01-27")).not.toBeNull();
    expect(blocRendezVous(publies, "2027-01-28")).toBeNull();
    expect(blocRendezVous([], "2026-12-02")).toBeNull();
  });
});
