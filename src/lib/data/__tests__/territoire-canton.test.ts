import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {} }));

import { cantonPage } from "@/lib/data/territoire-canton";

// Invented pairs and communes, shaped as the readers return them.
const election = {
  slug: "departementales-2021",
  title: "Élections départementales de 2021",
  round1Date: new Date("2021-06-20"),
  round2Date: new Date("2021-06-27"),
};
const candidacies = [
  {
    id: "a",
    candidateName: "M. UN Paul et Mme UNE Léa",
    partyLabel: "BC-DIV",
    constituencyName: "Exemple-1",
  },
  {
    id: "b",
    candidateName: "Mme DEUX Zoé et M. DEUX Tom",
    partyLabel: "BC-DVG",
    constituencyName: "Exemple-1",
  },
  {
    id: "c",
    candidateName: "M. TROIS Max et Mme TROIS Eva",
    partyLabel: null,
    constituencyName: "Exemple-1",
  },
];
const votes = [
  { candidacyId: "a", round: 1, votes: 300 },
  { candidacyId: "b", round: 1, votes: 500 },
  { candidacyId: "c", round: 1, votes: 200 },
  { candidacyId: "a", round: 2, votes: 450 },
  { candidacyId: "b", round: 2, votes: 550 },
];
const conseiller = (
  lastName: string,
  gender: string,
  start: string,
  functionLabel: string | null = null
) => ({
  firstName: "Camille",
  lastName,
  gender,
  mandateStart: new Date(start),
  functionLabel,
  registerDate: new Date("2026-11-20"),
});
const base = {
  code: "2901",
  election,
  candidacies,
  votes,
  communes: [
    { communeId: "29002", name: "Zèbre", cantons: 1 },
    { communeId: "29001", name: "Abeille", cantons: 1 },
  ],
  conseillers: [conseiller("B", "F", "2021-07-01"), conseiller("A", "M", "2021-07-01")],
  today: new Date("2026-11-29"),
};
const pop = (communeId: string, n: number, millesime = 2023, effectiveFrom = "2026-01-01") => ({
  communeId,
  millesime,
  populationMunicipale: n,
  effectiveFrom: new Date(effectiveFrom),
  producer: "INSEE",
  sourceUrl: "https://www.insee.fr/",
});

describe("cantonPage", () => {
  it("additionne les voix par tour et calcule les parts sur la somme des voix des binômes", () => {
    const page = cantonPage(base)!;
    expect(page.name).toBe("Exemple-1");
    expect(page.departmentCode).toBe("29");
    expect(page.tours.map((t) => t.round)).toEqual([1, 2]);
    const [t1, t2] = page.tours;
    expect(t1!.validVotes).toBe(1000);
    expect(t1!.binomes.map((b) => [b.name, b.pct])).toEqual([
      ["Mme DEUX Zoé et M. DEUX Tom", 50],
      ["M. UN Paul et Mme UNE Léa", 30],
      ["M. TROIS Max et Mme TROIS Eva", 20],
    ]);
    expect(t2!.binomes[0]).toMatchObject({ votes: 550, pct: 55, nuance: "BC-DVG" });
    expect(t2!.date).toBe("2021-06-27");
  });

  it("n'a pas de page quand aucun binôme ne s'est présenté", () => {
    expect(cantonPage({ ...base, candidacies: [] })).toBeNull();
  });

  it("garde les binômes candidats même sans voix publiées", () => {
    const page = cantonPage({ ...base, votes: [] })!;
    expect(page.tours).toEqual([]);
    expect(page.binomesCount).toBe(3);
  });

  it("range les communes par ordre alphabétique et marque celles partagées entre cantons", () => {
    const page = cantonPage({
      ...base,
      communes: [...base.communes, { communeId: "29019", name: "Brest", cantons: 6 }],
    })!;
    expect(page.communes.map((c) => [c.name, c.partagee])).toEqual([
      ["Abeille", false],
      ["Brest", true],
      ["Zèbre", false],
    ]);
  });

  it("additionne la population seulement sans commune partagée, d'un même millésime en vigueur", () => {
    const pops = [pop("29001", 1000), pop("29002", 2500), pop("29002", 9999, 2024, "2027-01-01")];
    expect(cantonPage({ ...base, populations: pops })!.population).toMatchObject({
      total: 3500,
      millesime: 2023,
    });
    const partage = cantonPage({
      ...base,
      communes: [...base.communes, { communeId: "29019", name: "Brest", cantons: 6 }],
      populations: [...pops, pop("29019", 140000)],
    })!;
    expect(partage.population).toBeNull();
    expect(cantonPage({ ...base, populations: [pop("29001", 1000)] })!.population).toBeNull();
  });

  it("reprend les conseillers du registre avec leur rang, sans les déduire des résultats", () => {
    const page = cantonPage({
      ...base,
      conseillers: [
        conseiller("Tarditi", "F", "2026-06-01"),
        conseiller("Tournier", "F", "2021-07-01", "11ème Vice-président du conseil départemental"),
        conseiller(
          "Du Buit",
          "M",
          "2021-07-01",
          "Président de commission du conseil départemental"
        ),
      ],
    })!;
    expect(page.conseillers.map((c) => [c.lastName, c.rang])).toEqual([
      ["Du Buit", null],
      ["Tournier", 11],
      ["Tarditi", null],
    ]);
    expect(page.registerDate).toBe("2026-11-20");
  });
});
