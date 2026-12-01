import { describe, expect, it } from "vitest";
import type { ScrutinAgregeBlock } from "@/lib/data/territoires-scrutins";
import {
  communeScrutins,
  enTete,
  latestScrutinPerType,
  NUANCE_NOTE,
  noteCommunePartagee,
  scrutinAgrege,
} from "@/lib/territoires/commune-elections";

const SOURCE = { label: "Données des élections agrégées", url: "https://www.data.gouv.fr/x" };

// Brest, departmental 2021 round 1, two of its five cantons.
const DEPARTEMENTALES: ScrutinAgregeBlock = {
  electionSlug: "departementales-2021",
  type: "DEPARTEMENTALES",
  title: "Départementales 2021",
  round1Date: "2021-06-20T00:00:00.000Z",
  perimetres: [
    { code: "CAN-2901", name: "Brest-1" },
    { code: "CAN-2902", name: "Brest-2" },
  ],
  source: SOURCE,
  tours: [
    {
      round: 1,
      date: "2021-06-20T00:00:00.000Z",
      registeredVoters: 84663,
      actualVoters: 25300,
      participationRate: 29.88,
      blankVotes: 1531,
      nullVotes: 0,
      validVotes: 23769,
      candidatsTotal: 2,
      importedAt: "2026-11-29T15:20:00.000Z",
      candidats: [
        {
          name: "Mme BONNARD LE FLOC'H Frédérique et M. TRABELSI Hosny",
          listName: null,
          nuance: "BC-UG",
          votes: 2013,
          pct: 8.47,
          perimetre: { code: "CAN-2901", name: "Brest-1" },
        },
        {
          name: "Mme GUEYE Marie et M. SALAMI Réza",
          listName: null,
          nuance: "BC-UG",
          votes: 1886,
          pct: 7.93,
          perimetre: { code: "CAN-2902", name: "Brest-2" },
        },
      ],
    },
  ],
};

const EUROPEENNES: ScrutinAgregeBlock = {
  ...DEPARTEMENTALES,
  electionSlug: "europeennes-2024",
  type: "EUROPEENNES",
  title: "Européennes 2024",
  round1Date: "2024-06-09T00:00:00.000Z",
  perimetres: [],
  tours: [
    {
      ...DEPARTEMENTALES.tours[0]!,
      date: "2024-06-09T00:00:00.000Z",
      candidatsTotal: 1,
      candidats: [
        {
          name: "RÉVEILLER L'EUROPE",
          listName: "RÉVEILLER L'EUROPE",
          nuance: "LUG",
          votes: 9807,
          pct: 22.08,
          perimetre: null,
        },
      ],
    },
  ],
};

// The same pair, alone in a commune lying in one canton.
const UN_CANTON: ScrutinAgregeBlock = {
  ...DEPARTEMENTALES,
  perimetres: [DEPARTEMENTALES.perimetres[0]!],
  tours: [{ ...DEPARTEMENTALES.tours[0]!, candidats: [DEPARTEMENTALES.tours[0]!.candidats[0]!] }],
};

type Candidat = ScrutinAgregeBlock["tours"][number]["candidats"][number];
const circo = (n: number) => ({
  code: `29-290${n}`,
  name: `${n}ème circonscription (Finistère)`,
});
const candidat = (name: string, votes: number, n: number): Candidat => ({
  name,
  listName: null,
  nuance: "DIV",
  votes,
  // What the data layer computes today: a share of the whole commune's valid votes.
  pct: Math.round((votes / 60000) * 10000) / 100,
  perimetre: circo(n),
});

// Brest, legislative 2024: two constituencies, a second round in the 2nd only. Candidate C stood
// in the 3rd and had one polling station of the commune: its few votes must not be ranked against
// the 2nd constituency's candidates, nor turned into a share of the whole commune.
const LEGISLATIVES_2: ScrutinAgregeBlock = {
  electionSlug: "legislatives-2024",
  type: "LEGISLATIVES",
  title: "Législatives 2024",
  round1Date: "2024-06-30T00:00:00.000Z",
  perimetres: [circo(2), circo(3)],
  source: SOURCE,
  tours: [
    {
      ...DEPARTEMENTALES.tours[0]!,
      round: 1,
      date: "2024-06-30T00:00:00.000Z",
      participationRate: 66.1,
      validVotes: 60000,
      candidatsTotal: 4,
      candidats: [
        candidat("Pierre-Yves CADALEN", 20200, 2),
        candidat("A", 15000, 2),
        candidat("B", 14000, 3),
        candidat("C", 180, 3),
      ],
    },
    {
      ...DEPARTEMENTALES.tours[0]!,
      round: 2,
      date: "2024-07-07T00:00:00.000Z",
      participationRate: 67.2,
      validVotes: 40000,
      candidatsTotal: 2,
      candidats: [candidat("Pierre-Yves CADALEN", 22000, 2), candidat("A", 18000, 2)],
    },
  ],
};

describe("commune partagée entre plusieurs circonscriptions ou cantons", () => {
  it("un seul périmètre : aucun groupe, aucune mention, la part reste", () => {
    const s = scrutinAgrege({
      ...LEGISLATIVES_2,
      perimetres: [circo(2)],
      tours: [
        {
          ...LEGISLATIVES_2.tours[0]!,
          candidats: LEGISLATIVES_2.tours[0]!.candidats.filter(
            (c) => c.perimetre!.code === "29-2902"
          ),
        },
      ],
    })!;
    expect(s.partage).toBeUndefined();
    expect(enTete(s)).toEqual({ label: "Pierre-Yves CADALEN", pct: 33.67 });
    expect(s.tours[0]!.groupes).toBeUndefined();
    expect(s.tours[0]!.rows.map((r) => r.pct)).toEqual([33.67, 25]);
  });

  it("deux circonscriptions : personne en tête, chaque part prise dans sa circonscription", () => {
    const s = scrutinAgrege(LEGISLATIVES_2)!;
    expect(enTete(s)).toEqual({ label: "2 circonscriptions", pct: null });
    const t1 = s.tours[0]!;
    expect(t1.rows).toEqual([]);
    expect(t1.participationRate).toBe(66.1);
    // 20 200 / (20 200 + 15 000), never 20 200 / 60 000 (the whole commune: 33,67 %).
    expect(
      t1.groupes!.map((g) => [g.label, g.href, ...g.rows.map((r) => [r.votes, r.pct])])
    ).toEqual([
      ["2ème circonscription", null, [20200, 57.39], [15000, 42.61]],
      ["3ème circonscription", null, [14000, 98.73], [180, 1.27]],
    ]);
    expect(t1.perimetresSansResultat).toBeUndefined();
  });

  it("un tour coupé à la lecture garde les voix seules et le dit", () => {
    const s = scrutinAgrege({
      ...LEGISLATIVES_2,
      tours: [{ ...LEGISLATIVES_2.tours[0]!, candidatsTotal: 9 }, LEGISLATIVES_2.tours[1]!],
    })!;
    expect(s.tours[0]!.groupes!.flatMap((g) => g.rows).every((r) => r.pct === null)).toBe(true);
    // The uncut round keeps its shares; the note covers the block, so it speaks of votes.
    expect(s.tours[1]!.groupes![0]!.rows.map((r) => r.pct)).toEqual([55, 45]);
    expect(s.partage!.note).toContain("Les résultats sont donnés en voix");
  });

  it("périmètre sans second tour : dit où le second tour n'a pas eu lieu", () => {
    const t2 = scrutinAgrege(LEGISLATIVES_2)!.tours[1]!;
    expect(t2.groupes!.map((g) => g.label)).toEqual(["2ème circonscription"]);
    expect(t2.perimetresSansResultat).toEqual(["3ème circonscription"]);
  });

  it("place la note de partage à part des notes de bas de bloc, et dit sur quoi la part est prise", () => {
    const s = scrutinAgrege(LEGISLATIVES_2)!;
    expect(s.notes).toEqual([NUANCE_NOTE]);
    expect(s.partage!.note).toContain(
      "2 circonscriptions : 2ème circonscription et 3ème circonscription. Chaque candidat"
    );
    expect(s.partage!.note).toContain(
      "La part de chaque candidat est calculée sur les voix de tous les candidats de sa circonscription dans la commune, et non sur toute la commune."
    );
  });

  it("cinq cantons : mention, un groupe par canton dans l'ordre des codes, lien vers chaque canton", () => {
    const cantons = [1, 2, 3, 4, 5].map((n) => ({ code: `CAN-290${n}`, name: `Brest-${n}` }));
    const s = scrutinAgrege({
      ...DEPARTEMENTALES,
      perimetres: cantons,
      tours: [
        {
          ...DEPARTEMENTALES.tours[0]!,
          // Sorted by votes across the commune, as the query returns them.
          candidats: [5, 3, 1, 4, 2].map((n, i) => ({
            ...DEPARTEMENTALES.tours[0]!.candidats[0]!,
            name: `Binôme ${n}`,
            votes: 3000 - i * 100,
            perimetre: cantons[n - 1]!,
          })),
        },
      ],
    })!;
    expect(enTete(s)).toEqual({ label: "5 cantons", pct: null });
    expect(s.partage!.note).toContain("5 cantons : Brest-1, Brest-2, Brest-3, Brest-4 et Brest-5.");
    expect(s.tours[0]!.groupes!.map((g) => [g.label, g.href, g.rows[0]!.label])).toEqual([
      ["Canton de Brest-1", "/territoires/cantons/brest-1-2901", "Binôme 1"],
      ["Canton de Brest-2", "/territoires/cantons/brest-2-2902", "Binôme 2"],
      ["Canton de Brest-3", "/territoires/cantons/brest-3-2903", "Binôme 3"],
      ["Canton de Brest-4", "/territoires/cantons/brest-4-2904", "Binôme 4"],
      ["Canton de Brest-5", "/territoires/cantons/brest-5-2905", "Binôme 5"],
    ]);
    // One pair per canton here: each holds all its canton's votes in the commune.
    expect(s.tours[0]!.groupes!.flatMap((g) => g.rows).every((r) => r.pct === 100)).toBe(true);
    expect(s.partage!.note).toContain("La part de chaque binôme est calculée sur les voix de tous");
  });
});

describe("scrutinAgrege", () => {
  it("garde le binôme tel que publié, sa nuance et sa part dans un canton unique", () => {
    const s = scrutinAgrege(UN_CANTON)!;
    expect(s.type).toBe("DEPARTEMENTALES");
    expect(s.rowsNoun).toBe("binômes");
    expect(s.partage).toBeUndefined();
    expect(s.tours[0]!.groupes).toBeUndefined();
    expect(s.tours[0]!.rows[0]).toMatchObject({
      label: "Mme BONNARD LE FLOC'H Frédérique et M. TRABELSI Hosny",
      detail: "nuance BC-UG",
      votes: 2013,
      pct: 8.47,
      status: null,
    });
  });

  it("n'attribue aucun élu : aucune ligne ne porte de statut", () => {
    const s = scrutinAgrege(DEPARTEMENTALES)!;
    const rows = s.tours.flatMap((t) => [...t.rows, ...(t.groupes ?? []).flatMap((g) => g.rows)]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.status === null)).toBe(true);
  });

  it("dit la nuance attribuée par gabarit, et le partage hors des notes de bas de bloc", () => {
    expect(scrutinAgrege(DEPARTEMENTALES)!.notes).toEqual([NUANCE_NOTE]);
  });

  it("nomme une liste européenne par son nom, sans périmètre", () => {
    const s = scrutinAgrege(EUROPEENNES)!;
    expect(s.rowsNoun).toBe("listes");
    expect(s.tours[0]!.rows[0]).toMatchObject({
      label: "RÉVEILLER L'EUROPE",
      detail: "nuance LUG",
    });
    expect(s.notes).toEqual([NUANCE_NOTE]);
    expect(enTete(s)).toEqual({ label: "RÉVEILLER L'EUROPE", pct: 22.08 });
  });

  it("nomme une liste régionale par sa tête, faute de nom publié", () => {
    const s = scrutinAgrege({
      ...EUROPEENNES,
      type: "REGIONALES",
      electionSlug: "regionales-2021",
      tours: [
        {
          ...EUROPEENNES.tours[0]!,
          candidats: [
            {
              ...EUROPEENNES.tours[0]!.candidats[0]!,
              name: "Loïg CHESNAIS-GIRARD",
              listName: null,
            },
          ],
        },
      ],
    })!;
    expect(s.tours[0]!.rows[0]!.label).toBe("Liste conduite par Loïg CHESNAIS-GIRARD");
  });

  it("signale une coupe dans les candidats, jamais en silence", () => {
    const s = scrutinAgrege({
      ...DEPARTEMENTALES,
      tours: [{ ...DEPARTEMENTALES.tours[0]!, candidatsTotal: 7 }],
    })!;
    expect(s.notes).toContain("1er tour : seuls les 2 plus hauts résultats sur 7 sont repris ici.");
  });

  it("lit la date de lecture de la source et renvoie à la page nationale", () => {
    const s = scrutinAgrege(EUROPEENNES)!;
    expect(s.importedAt).toBe("2026-11-29T15:20:00.000Z");
    expect(s.resultsHref).toBe("/elections/europeennes-2024");
    expect(s.source).toEqual(SOURCE);
  });

  it("renvoie à la page du canton d'une commune non partagée, départementales seulement", () => {
    expect(scrutinAgrege(UN_CANTON)!.perimetreLinks).toEqual([
      { label: "Canton de Brest-1", href: "/territoires/cantons/brest-1-2901" },
    ]);
    expect(scrutinAgrege(EUROPEENNES)!.perimetreLinks).toBeUndefined();
    // Shared: each canton is linked from its group heading, not repeated below the source.
    expect(scrutinAgrege(DEPARTEMENTALES)!.perimetreLinks).toBeUndefined();
  });

  it("n'existe pas sans aucun résultat", () => {
    expect(
      scrutinAgrege({ ...EUROPEENNES, tours: [{ ...EUROPEENNES.tours[0]!, candidats: [] }] })
    ).toBeNull();
  });
});

describe("noteCommunePartagee", () => {
  it("ne dit rien d'une commune dans une seule circonscription", () => {
    expect(noteCommunePartagee("LEGISLATIVES", [{ code: "29-2902", name: "2ème" }])).toBeNull();
  });

  it("ne dit rien pour une élection qui n'est pas découpée en circonscriptions", () => {
    expect(noteCommunePartagee("REGIONALES", DEPARTEMENTALES.perimetres)).toBeNull();
  });

  it("énumère les circonscriptions d'une commune partagée", () => {
    expect(
      noteCommunePartagee("LEGISLATIVES", [
        { code: "29-2902", name: "2ème circonscription (Finistère)" },
        { code: "29-2903", name: "3ème circonscription (Finistère)" },
      ])
    ).toContain("2 circonscriptions : 2ème circonscription et 3ème circonscription.");
  });
});

describe("communeScrutins avec les scrutins agrégés", () => {
  it("place les nouveaux scrutins par date, le plus récent en premier, une ligne par type", () => {
    const all = communeScrutins(
      { municipales2026: null, presidentielles: { blocks: [], agregatTerritoire: null } },
      "29019",
      [],
      [DEPARTEMENTALES, EUROPEENNES]
    );
    expect(all.map((s) => s.slug)).toEqual(["europeennes-2024", "departementales-2021"]);
    expect(latestScrutinPerType(all)).toHaveLength(2);
  });
});
