import { describe, expect, it, vi } from "vitest";

const queryRaw = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ db: { $queryRaw: queryRaw } }));

import { resultatsAgregesSyncKey } from "@/config/elections-agregees";
import {
  blocsScrutins,
  readCommuneScrutinsAgreges,
  type ScrutinAgregeRow,
} from "@/lib/data/territoires-scrutins";

// Brest (29019), legislative 2024: the first two rows as written on 2026-11-29, the third one
// fictional, to put the commune across two constituencies.
const ligne = (o: Partial<ScrutinAgregeRow>): ScrutinAgregeRow => ({
  slug: "legislatives-2024",
  type: "LEGISLATIVES",
  title: "Élections législatives de 2024",
  shortTitle: "Législatives 2024",
  round1Date: new Date("2024-06-30"),
  round2Date: new Date("2024-07-07"),
  round: 1,
  registeredVoters: 85102,
  actualVoters: 57974,
  participationRate: "68.12",
  blankVotes: 1455,
  nullVotes: 0,
  validVotes: 56519,
  lastSyncAt: new Date("2026-11-29T14:57:00Z"),
  candidats: [
    {
      name: "Pierre-Yves CADALEN",
      listName: null,
      nuance: "UG",
      code: "29-2902",
      perimetre: "2ème circonscription (Finistère)",
      votes: 16202,
    },
    {
      name: "Denis KERVELLA",
      listName: null,
      nuance: "RN",
      code: "29-2902",
      perimetre: "2ème circonscription (Finistère)",
      votes: 9300,
    },
    {
      name: "Camille EXEMPLE",
      listName: null,
      nuance: "ENS",
      code: "29-2901",
      perimetre: "1ère circonscription (Finistère)",
      votes: 5000,
    },
  ],
  total: 18,
  ...o,
});

describe("blocsScrutins", () => {
  it("ne rend rien sans ligne publiée pour la commune", () => {
    expect(blocsScrutins([])).toEqual([]);
  });

  it("lit un tour : participation en nombre, part des exprimés, date de lecture", () => {
    const [bloc] = blocsScrutins([ligne({})]);
    const tour = bloc!.tours[0]!;
    expect(bloc!.title).toBe("Législatives 2024");
    expect(tour).toMatchObject({
      round: 1,
      date: "2024-06-30T00:00:00.000Z",
      participationRate: 68.12,
      validVotes: 56519,
      candidatsTotal: 18,
      importedAt: "2026-11-29T14:57:00.000Z",
    });
    expect(tour.candidats[0]).toEqual({
      name: "Pierre-Yves CADALEN",
      listName: null,
      nuance: "UG",
      votes: 16202,
      pct: 28.67,
      perimetre: { code: "29-2902", name: "2ème circonscription (Finistère)" },
    });
  });

  it("donne les périmètres de la commune, triés, pour dire qu'elle est partagée", () => {
    const [bloc] = blocsScrutins([ligne({})]);
    expect(bloc!.perimetres.map((p) => p.code)).toEqual(["29-2901", "29-2902"]);
  });

  it("ne donne aucun périmètre à une liste nationale", () => {
    const [bloc] = blocsScrutins([
      ligne({
        slug: "europeennes-2024",
        type: "EUROPEENNES",
        candidats: [
          {
            name: "BESOIN D'EUROPE",
            listName: "BESOIN D'EUROPE",
            nuance: "LENS",
            code: null,
            perimetre: null,
            votes: 6159,
          },
        ],
      }),
    ]);
    expect(bloc!.perimetres).toEqual([]);
    expect(bloc!.tours[0]!.candidats[0]!.perimetre).toBeNull();
  });

  it("groupe les deux tours d'un scrutin et garde l'ordre des scrutins reçu", () => {
    const blocs = blocsScrutins([
      ligne({ slug: "europeennes-2024", type: "EUROPEENNES", round2Date: null }),
      ligne({}),
      ligne({ round: 2, validVotes: 56128, total: 5 }),
    ]);
    expect(blocs.map((b) => [b.electionSlug, b.tours.map((t) => t.round)])).toEqual([
      ["europeennes-2024", [1]],
      ["legislatives-2024", [1, 2]],
    ]);
    expect(blocs[1]!.tours[1]!.date).toBe("2024-07-07T00:00:00.000Z");
  });

  it("ne calcule aucune part sans exprimés connus", () => {
    const [bloc] = blocsScrutins([ligne({ validVotes: null })]);
    expect(bloc!.tours[0]!.candidats.every((c) => c.pct === null)).toBe(true);
  });

  it("lit la date dans la clé que l'importeur écrit", () => {
    // The SQL rebuilds this key by concatenation: 'resultats-agreges:' || slug || ':t' || round.
    expect(resultatsAgregesSyncKey("legislatives-2024", 2)).toBe(
      "resultats-agreges:legislatives-2024:t2"
    );
  });
});

describe("readCommuneScrutinsAgreges", () => {
  it("ne rend aucun scrutin tant que la table des résultats n'existe pas", async () => {
    queryRaw.mockRejectedValueOnce(
      new Error('Raw query failed. Code: `42P01`. relation "CommuneCandidacyResult" does not exist')
    );
    expect(await readCommuneScrutinsAgreges("29019")).toEqual([]);
  });

  it("laisse passer toute autre erreur de la base", async () => {
    queryRaw.mockRejectedValueOnce(
      new Error("Raw query failed. Code: `57014`. canceling statement")
    );
    await expect(readCommuneScrutinsAgreges("29019")).rejects.toThrow("57014");
  });
});
