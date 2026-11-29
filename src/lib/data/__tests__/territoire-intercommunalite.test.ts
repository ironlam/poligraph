import { describe, expect, it, vi } from "vitest";

const findUnique = vi.hoisted(() => vi.fn());
const findMany = vi.hoisted(() => vi.fn());
const populations = vi.hoisted(() => vi.fn(async () => []));
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    intercommunalite: { findUnique },
    communeIntercommunalite: { findMany },
    communePopulation: { findMany: populations },
  },
}));

import {
  getIntercommunalitePage,
  intercommunalitePage,
  MAX_COMMUNES_MEMBRES,
} from "@/lib/data/territoire-intercommunalite";

const body = {
  siren: "242900314",
  name: "Brest Métropole",
  nature: "METRO" as const,
  situationDate: new Date("2026-01-01"),
  sourceLabel: "INSEE, EPCI à fiscalité propre au 1er janvier 2026",
  sourceUrl: "https://www.insee.fr/fr/information/2510634",
};
const membre = (communeId: string, name: string, departmentCode = "29") => ({
  communeId,
  commune: { name, departmentCode },
});

describe("intercommunalitePage", () => {
  it("range les communes par ordre alphabétique, sans autre classement", () => {
    const page = intercommunalitePage(body, [
      membre("29235", "Plouzané"),
      membre("29019", "Brest"),
      membre("29069", "Le Relecq-Kerhuon"),
      membre("29075", "Guipavas"),
    ]);
    expect(page?.membres.map((m) => m.name)).toEqual([
      "Brest",
      "Guipavas",
      "Le Relecq-Kerhuon",
      "Plouzané",
    ]);
    expect(page).toMatchObject({
      natureLabel: "métropole",
      situationDate: "2026-01-01T00:00:00.000Z",
      departements: ["29"],
    });
  });

  it("donne chaque département d'une intercommunalité qui en couvre plusieurs", () => {
    const page = intercommunalitePage(body, [membre("56001", "B", "56"), membre("29019", "A")]);
    expect(page?.departements).toEqual(["29", "56"]);
  });

  it("n'ouvre pas de page pour la Métropole de Lyon, ni sans commune membre", () => {
    expect(
      intercommunalitePage({ ...body, nature: "MET69" }, [membre("69123", "Lyon", "69")])
    ).toBeNull();
    expect(intercommunalitePage(body, [])).toBeNull();
  });
});

describe("getIntercommunalitePage", () => {
  it("borne la lecture des communes membres", async () => {
    findUnique.mockResolvedValueOnce(body);
    findMany.mockResolvedValueOnce([membre("29019", "Brest")]);
    await getIntercommunalitePage("242900314");
    expect(findMany.mock.calls[0]![0]).toMatchObject({
      where: { siren: "242900314", validTo: null },
      take: MAX_COMMUNES_MEMBRES,
    });
  });

  it("ne lit rien pour un code qui n'est pas un SIREN", async () => {
    findUnique.mockClear();
    expect(await getIntercommunalitePage("29019")).toBeNull();
    expect(findUnique).not.toHaveBeenCalled();
  });
});

describe("population de l'intercommunalité", () => {
  const pop = (communeId: string, millesime: number, populationMunicipale: number) => ({
    communeId,
    millesime,
    populationMunicipale,
    effectiveFrom: new Date(`${millesime + 3}-01-01`),
    producer: "INSEE",
    sourceUrl: "https://www.insee.fr/fr/statistiques/8290591",
  });
  const rows = [membre("29019", "Brest"), membre("29075", "Guipavas")];

  it("additionne les populations du dernier millésime, le même pour toutes les communes", () => {
    const page = intercommunalitePage(body, rows, [
      pop("29019", 2022, 140000),
      pop("29019", 2023, 142346),
      pop("29075", 2023, 15538),
    ]);
    expect(page?.population).toEqual({
      total: 157884,
      vintage: {
        millesime: 2023,
        effectiveFrom: "2026-01-01",
        producer: "INSEE",
        sourceUrl: "https://www.insee.fr/fr/statistiques/8290591",
      },
    });
    expect(page?.membres.map((m) => m.population)).toEqual([142346, 15538]);
  });

  it("ne donne aucun total si une commune manque ou porte un autre millésime", () => {
    expect(intercommunalitePage(body, rows, [pop("29019", 2023, 142346)])?.population).toBeNull();
    expect(
      intercommunalitePage(body, rows, [pop("29019", 2023, 142346), pop("29075", 2022, 15000)])
        ?.population
    ).toBeNull();
  });

  it("garde le millésime en vigueur tant que le suivant n'est pas entré en vigueur", () => {
    // Published in December 2026, in force on 1 January 2027: not shown on 29 November 2026.
    const page = intercommunalitePage(
      body,
      rows,
      [
        pop("29019", 2023, 142346),
        pop("29019", 2024, 143000),
        pop("29075", 2023, 15538),
        pop("29075", 2024, 15600),
      ],
      new Date("2026-11-29T12:00:00Z")
    );
    expect(page?.population?.vintage.millesime).toBe(2023);
    expect(page?.membres.map((m) => m.population)).toEqual([142346, 15538]);
  });
});
