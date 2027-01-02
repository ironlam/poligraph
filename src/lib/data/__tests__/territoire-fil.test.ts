import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ findMany: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));

vi.mock("next/cache", () => ({ cacheTag: h.cacheTag, cacheLife: h.cacheLife }));
vi.mock("@/lib/db", () => ({ db: { territoireEvenement: { findMany: h.findMany } } }));

import {
  FIL_LIMIT,
  FLUX_LIMIT,
  getFilTerritoire,
  getFluxTerritoire,
  getRapportsCrcTerritoire,
  RAPPORTS_CRC_LIMIT,
} from "@/lib/data/territoire-fil";
import { parseEvenementPayload } from "@/lib/territoires/evenements";

const row = (over: Record<string, unknown> = {}) => ({
  id: "ev-1",
  type: "CHANGEMENT_MAIRE",
  occurredOn: new Date("2026-10-03T00:00:00Z"),
  payload: { nom: "Claire Martin", predecesseur: "Paul Durand" },
  sourceLabel: "Répertoire national des élus",
  sourceUrl: "https://www.data.gouv.fr/datasets/repertoire-national-des-elus-1",
  ...over,
});

beforeEach(() => vi.clearAllMocks());

describe("getFilTerritoire", () => {
  it("lit les seuls événements publiés d'un territoire, les plus récents d'abord", async () => {
    h.findMany.mockResolvedValueOnce([row()]);
    const fil = await getFilTerritoire("COM", "29019");

    expect(h.findMany).toHaveBeenCalledTimes(1);
    const args = h.findMany.mock.calls[0]?.[0];
    expect(args.where).toEqual({
      territoryType: "COM",
      territoryCode: "29019",
      status: "PUBLISHED",
      // Council documents stay out of the three lines (they go to the RSS feed).
      type: { not: "DOCUMENT_CONSEIL_MUNICIPAL" },
    });
    expect(args.orderBy[0]).toEqual({ occurredOn: "desc" });
    expect(fil).toEqual([
      {
        id: "ev-1",
        date: "2026-10-03",
        evenement: { type: "CHANGEMENT_MAIRE", nom: "Claire Martin", predecesseur: "Paul Durand" },
        source: {
          label: "Répertoire national des élus",
          url: "https://www.data.gouv.fr/datasets/repertoire-national-des-elus-1",
        },
      },
    ]);
  });

  it("tient une date à venir hors du fil et du flux, horloge lue hors du cache", async () => {
    const demain = new Date(Date.now() + 86_400_000);
    const rdv = {
      type: "RENDEZ_VOUS_CANDIDAT",
      payload: { nom: "Jean Exemple", forme: "MEETING", lieu: "Brest", confirme: false },
      candidacy: { politician: { slug: "jean-exemple", fullName: "Jean Exemple" } },
    };
    h.findMany.mockResolvedValue([
      row({ id: "ev-0", occurredOn: demain, ...rdv }),
      row({ id: "ev-1", ...rdv }),
      row({ id: "ev-2", candidacy: null }),
    ]);
    const fil = await getFilTerritoire("COM", "29019");
    expect(fil.map((e) => e.id)).toEqual(["ev-1", "ev-2"]);
    expect((await getFluxTerritoire("REG", "53")).map((e) => e.id)).toEqual(["ev-1", "ev-2"]);
    // The query itself carries no date: the cached rows do not depend on the day they were read.
    for (const [args] of h.findMany.mock.calls) expect(args.where).not.toHaveProperty("occurredOn");
    expect(fil[0]?.lien).toEqual({
      label: "Fiche présidentielle 2027 : Jean Exemple",
      href: "/elections/presidentielle-2027/candidats/jean-exemple",
    });
    expect(fil[1]).not.toHaveProperty("lien");
  });

  it("pose le profil synced et le tag du territoire, région comprise", async () => {
    h.findMany.mockResolvedValue([]);
    await getFilTerritoire("DEP", "29");
    expect(h.cacheLife).toHaveBeenCalledWith("synced");
    expect(h.cacheTag).toHaveBeenLastCalledWith("territoires", "territoire:29");
    await getFilTerritoire("REG", "53");
    expect(h.cacheTag).toHaveBeenLastCalledWith("territoires", "territoire:region-53");
  });

  it("garde trois lignes au plus", async () => {
    h.findMany.mockResolvedValueOnce([1, 2, 3, 4, 5].map((n) => row({ id: `ev-${n}` })));
    const fil = await getFilTerritoire("COM", "29019");
    expect(FIL_LIMIT).toBe(3);
    expect(fil.map((e) => e.id)).toEqual(["ev-1", "ev-2", "ev-3"]);
  });

  it("écarte un événement au contenu invalide ou à la source non https", async () => {
    h.findMany.mockResolvedValueOnce([
      row({ id: "inconnu", type: "RUMEUR" }),
      row({ id: "champ-en-trop", payload: { nom: "A B", predecesseur: null, phrase: "libre" } }),
      row({ id: "source", sourceUrl: "javascript:alert(1)" }),
      row({ id: "bon" }),
    ]);
    const fil = await getFilTerritoire("COM", "29019");
    expect(fil.map((e) => e.id)).toEqual(["bon"]);
  });

  it("rend un fil vide tant que la table n'existe pas, et propage toute autre erreur", async () => {
    h.findMany.mockRejectedValueOnce({
      meta: { driverAdapterError: { cause: { kind: "TableDoesNotExist" } } },
    });
    expect(await getFilTerritoire("COM", "29019")).toEqual([]);
    h.findMany.mockRejectedValueOnce(new Error("connexion perdue"));
    await expect(getFilTerritoire("COM", "29019")).rejects.toThrow("connexion perdue");
  });
});

describe("getFluxTerritoire", () => {
  it("lit les seuls événements publiés du territoire, sous le tag du fil", async () => {
    h.findMany.mockResolvedValueOnce([
      row({ id: "bon" }),
      row({ id: "source", sourceUrl: "http://exemple.fr" }),
    ]);
    const flux = await getFluxTerritoire("REG", "53");

    const args = h.findMany.mock.calls[0]?.[0];
    expect(args.where).toEqual({
      territoryType: "REG",
      territoryCode: "53",
      status: "PUBLISHED",
    });
    expect(args.orderBy[0]).toEqual({ occurredOn: "desc" });
    expect(args.take).toBe(FLUX_LIMIT);
    expect(FLUX_LIMIT).toBe(50);
    expect(h.cacheLife).toHaveBeenCalledWith("synced");
    expect(h.cacheTag).toHaveBeenLastCalledWith("territoires", "territoire:region-53");
    expect(flux.map((e) => e.id)).toEqual(["bon"]);
  });
});

describe("getFluxTerritoire, rendez-vous des communes du département", () => {
  const rdv = (id: string, jour: string, createdAt: string) =>
    row({
      id,
      type: "RENDEZ_VOUS_CANDIDAT",
      occurredOn: new Date(`${jour}T00:00:00Z`),
      createdAt: new Date(createdAt),
      payload: { nom: "Jean Exemple", forme: "MEETING", lieu: "Lille", confirme: false },
    });

  it("les ajoute dès leur publication, à venir compris, classés par date de saisie", async () => {
    h.findMany.mockImplementation(async ({ where }) =>
      where.territoryType === "COM"
        ? [
            rdv("a-venir", "2999-01-12", "2026-12-24T09:00:00Z"),
            rdv("passe", "2026-12-05", "2026-10-02T09:00:00Z"),
          ]
        : [row({ id: "dep", occurredOn: new Date("2026-10-03T00:00:00Z") })]
    );
    const flux = await getFluxTerritoire("DEP", "59");
    expect(flux.map((e) => e.id)).toEqual(["a-venir", "dep", "passe"]);
    expect(flux[0]).toMatchObject({ date: "2999-01-12", saisiLe: "2026-12-24T09:00:00.000Z" });

    const args = h.findMany.mock.calls.map(([a]) => a).find((a) => a.where.type)!;
    expect(args.where).toEqual({
      type: "RENDEZ_VOUS_CANDIDAT",
      territoryType: "COM",
      territoryCode: { startsWith: "59" },
      status: "PUBLISHED",
    });
    expect(args.take).toBe(FLUX_LIMIT);
    expect(h.cacheTag).toHaveBeenCalledWith("flux-rendez-vous:59");
  });

  it("garde cinquante entrées au plus, les deux lectures confondues", async () => {
    h.findMany.mockImplementation(async ({ where }) =>
      Array.from({ length: FLUX_LIMIT }, (_, i) =>
        where.territoryType === "COM"
          ? rdv(`c${i}`, "2027-01-12", "2026-12-24T09:00:00Z")
          : row({ id: `d${i}` })
      )
    );
    expect(await getFluxTerritoire("DEP", "75")).toHaveLength(FLUX_LIMIT);
  });

  it("ne les ajoute ni au flux d'une région ni au fil du département", async () => {
    h.findMany.mockReset().mockResolvedValue([]);
    await getFluxTerritoire("REG", "32");
    await getFilTerritoire("DEP", "59");
    for (const [args] of h.findMany.mock.calls) expect(args.where.territoryType).not.toBe("COM");
  });
});

describe("parseEvenementPayload", () => {
  it("valide les trois types et leurs champs", () => {
    expect(
      parseEvenementPayload("CHANGEMENT_PRESIDENT", {
        conseil: "REGIONAL",
        nom: "Anne Morel",
        predecesseur: null,
      })
    ).toMatchObject({ type: "CHANGEMENT_PRESIDENT", conseil: "REGIONAL" });
    expect(
      parseEvenementPayload("RESULTAT_ELECTION", {
        electionSlug: "municipales-2026",
        electionLabel: "Municipales 2026",
        tour: 2,
      })
    ).toMatchObject({ type: "RESULTAT_ELECTION", tour: 2 });
  });

  it("refuse un champ manquant, un tour inconnu, un slug qui n'en est pas un", () => {
    expect(parseEvenementPayload("CHANGEMENT_MAIRE", { nom: "" })).toBeNull();
    expect(parseEvenementPayload("CHANGEMENT_MAIRE", null)).toBeNull();
    const base = { electionSlug: "municipales-2026", electionLabel: "Municipales 2026", tour: 1 };
    expect(parseEvenementPayload("RESULTAT_ELECTION", { ...base, tour: 3 })).toBeNull();
    expect(
      parseEvenementPayload("RESULTAT_ELECTION", { ...base, electionSlug: "../x" })
    ).toBeNull();
  });
});

describe("SQL manuel du fil", () => {
  const sql = readFileSync(
    join(process.cwd(), "prisma/migrations/manual/2026-11-15-territoire-evenements.sql"),
    "utf8"
  );

  it("active la RLS et n'ouvre à anon que les lignes publiées", () => {
    expect(sql).toContain('ALTER TABLE "TerritoireEvenement" ENABLE ROW LEVEL SECURITY');
    expect(sql).toMatch(/FOR SELECT TO anon\s+USING \("status" = 'PUBLISHED'\)/);
    expect(sql).not.toMatch(/FOR (INSERT|UPDATE|DELETE|ALL)/);
  });

  it("déclare les colonnes du modèle Prisma", () => {
    const schema = readFileSync(join(process.cwd(), "prisma/schema.prisma"), "utf8");
    const model = schema.match(/model TerritoireEvenement \{[\s\S]*?\n\}/)?.[0] ?? "";
    // Columns only: `candidacy` is the relation carried by the `candidacyId` column, which a
    // later file adds to the table.
    const fields = [...model.matchAll(/^\s{2}([a-zA-Z]+)\s+\S/gm)]
      .map((m) => m[1]!)
      .filter((field) => field !== "candidacy");
    const ajouts = readFileSync(
      join(
        process.cwd(),
        "prisma/migrations/manual/2026-12-02-territoire-evenement-candidature.sql"
      ),
      "utf8"
    );
    expect(fields.length).toBeGreaterThanOrEqual(12);
    for (const field of fields) expect(sql + ajouts).toContain(`"${field}"`);
  });
});

describe("getRapportsCrcTerritoire", () => {
  const rapport = (id: string) =>
    row({
      id,
      type: "RAPPORT_CRC",
      payload: {
        juridictionId: 143,
        document: "RAPPORT_OBSERVATIONS_DEFINITIVES",
        collectivite: "Département de la Meuse",
        cahier: null,
        titre: "Département de la Meuse",
      },
      sourceLabel: "Chambre régionale des comptes Grand Est",
      sourceUrl: "https://www.ccomptes.fr/fr/publications/departement-de-la-meuse-5",
    });

  it("lit les seuls rapports publiés du territoire, bornés, sous le cache du fil", async () => {
    h.findMany.mockResolvedValueOnce([rapport("r1"), rapport("r2")]);
    const rapports = await getRapportsCrcTerritoire("DEP", "55");
    const args = h.findMany.mock.calls[0]?.[0];
    expect(args.where).toEqual({
      type: "RAPPORT_CRC",
      territoryType: "DEP",
      territoryCode: "55",
      status: "PUBLISHED",
    });
    expect(args.take).toBe(RAPPORTS_CRC_LIMIT);
    expect(h.cacheLife).toHaveBeenCalledWith("synced");
    expect(h.cacheTag).toHaveBeenLastCalledWith("territoires", "territoire:55");
    expect(rapports.map((r) => r.id)).toEqual(["r1", "r2"]);
    expect(rapports[0]?.evenement.type).toBe("RAPPORT_CRC");
  });

  it("écarte un contenu qui ne passe plus son schéma", async () => {
    h.findMany.mockResolvedValueOnce([
      rapport("r1"),
      row({ id: "r2", type: "RAPPORT_CRC", payload: {} }),
    ]);
    expect((await getRapportsCrcTerritoire("DEP", "55")).map((r) => r.id)).toEqual(["r1"]);
  });
});
