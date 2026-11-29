import { describe, expect, it } from "vitest";
import type { ScrutinAgregeBlock } from "@/lib/data/territoires-scrutins";
import {
  communeScrutins,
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

describe("scrutinAgrege", () => {
  it("garde le binôme tel que publié, sa nuance et son canton quand la commune est partagée", () => {
    const s = scrutinAgrege(DEPARTEMENTALES)!;
    expect(s.type).toBe("DEPARTEMENTALES");
    expect(s.rowsNoun).toBe("binômes");
    expect(s.tours[0]!.rows[0]).toMatchObject({
      label: "Mme BONNARD LE FLOC'H Frédérique et M. TRABELSI Hosny",
      detail: "nuance BC-UG, Brest-1",
      votes: 2013,
      pct: 8.47,
      status: null,
    });
  });

  it("n'attribue aucun élu : aucune ligne ne porte de statut", () => {
    const s = scrutinAgrege(DEPARTEMENTALES)!;
    expect(s.tours.flatMap((t) => t.rows).every((r) => r.status === null)).toBe(true);
  });

  it("dit la nuance attribuée et le partage de la commune, par gabarit", () => {
    const s = scrutinAgrege(DEPARTEMENTALES)!;
    expect(s.notes).toEqual([
      NUANCE_NOTE,
      "La commune s'étend sur 2 cantons : Brest-1 et Brest-2. Ces résultats additionnent tous ses bureaux de vote ; chaque binôme ne se présentait que dans un canton, et aucun conseiller départemental n'est rattaché à la commune sur cette seule base.",
    ]);
  });

  it("nomme une liste européenne par son nom, sans périmètre", () => {
    const s = scrutinAgrege(EUROPEENNES)!;
    expect(s.rowsNoun).toBe("listes");
    expect(s.tours[0]!.rows[0]).toMatchObject({
      label: "RÉVEILLER L'EUROPE",
      detail: "nuance LUG",
    });
    expect(s.notes).toEqual([NUANCE_NOTE]);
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

  it("renvoie aux pages des cantons où vote la commune, départementales seulement", () => {
    expect(scrutinAgrege(DEPARTEMENTALES)!.perimetreLinks).toEqual([
      { label: "Canton de Brest-1", href: "/territoires/cantons/brest-1-2901" },
      { label: "Canton de Brest-2", href: "/territoires/cantons/brest-2-2902" },
    ]);
    expect(scrutinAgrege(EUROPEENNES)!.perimetreLinks).toBeUndefined();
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
