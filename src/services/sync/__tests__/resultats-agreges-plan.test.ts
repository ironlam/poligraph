import { describe, expect, it } from "vitest";
import type { LigneCandidatBureau, LigneGeneraleBureau } from "@/lib/api/elections-agregees";
import {
  ajouterCandidats,
  ajouterGeneraux,
  cleCandidat,
  conclure,
  creerAgregation,
} from "@/services/sync/resultats-agreges-plan";

// Values of the real extract (legislative 2024, round 1): stations 0001 and 0002 of Brest.
const general = (
  codeCommune: string,
  codeBureau: string,
  exprimes: number,
  autres: Partial<LigneGeneraleBureau> = {}
): LigneGeneraleBureau => ({
  idElection: "2024_legi_t1",
  codeDepartement: codeCommune.slice(0, 2),
  codeCommune,
  codeBureau,
  codeCirconscription: null,
  codeCanton: null,
  libelleCanton: null,
  inscrits: exprimes + 300,
  votants: exprimes + 20,
  blancs: 15,
  nuls: 5,
  exprimes,
  ...autres,
});

const candidat = (
  codeCommune: string,
  codeBureau: string,
  noPanneau: number,
  nom: string,
  voix: number,
  autres: Partial<LigneCandidatBureau> = {}
): LigneCandidatBureau => ({
  idElection: "2024_legi_t1",
  codeDepartement: codeCommune.slice(0, 2),
  codeCommune,
  codeBureau,
  noPanneau,
  voix,
  nuance: "DIV",
  nom,
  prenom: "X",
  liste: null,
  libelleAbregeListe: null,
  libelleEtenduListe: null,
  nomTeteListe: null,
  binome: null,
  ...autres,
});

const BREST = [
  candidat("29019", "0001", 2, "LE GAC", 207),
  candidat("29019", "0001", 4, "SMOLARZ", 220),
  candidat("29019", "0001", 1, "COLINET", 0),
  candidat("29019", "0002", 2, "LE GAC", 205),
  candidat("29019", "0002", 4, "SMOLARZ", 214),
  candidat("29019", "0002", 1, "COLINET", 1),
];

function plan(
  generaux: LigneGeneraleBureau[],
  candidats: LigneCandidatBureau[],
  idElection = "2024_legi_t1",
  communes = ["29019", "01001"]
) {
  const a = creerAgregation(idElection);
  // Fed in two batches, as the reader hands over row groups.
  ajouterGeneraux(a, generaux.slice(0, 1));
  ajouterGeneraux(a, generaux.slice(1));
  ajouterCandidats(a, candidats.slice(0, 2));
  ajouterCandidats(a, candidats.slice(2));
  return conclure(a, new Set(communes));
}

describe("conclure", () => {
  it("additionne les bureaux d'une commune, participation et voix", () => {
    const p = plan([general("29019", "0001", 427), general("29019", "0002", 420)], BREST);
    expect(p.tours).toEqual([
      {
        codeCommune: "29019",
        inscrits: 1447,
        votants: 887,
        blancs: 30,
        nuls: 10,
        exprimes: 847,
        perimetres: null,
      },
    ]);
    const voix = Object.fromEntries(p.resultats.map((r) => [r.cle.split("|")[2], r.voix]));
    expect(voix).toEqual({ "LE GAC": 412, SMOLARZ: 434, COLINET: 1 });
    expect(p.ecarts).toEqual([]);
    expect(p.nonEtablis).toEqual([]);
  });

  it("n'écrit pas de ligne à zéro voix mais garde le candidat", () => {
    const p = plan([general("29019", "0001", 427)], BREST.slice(0, 3));
    expect(p.resultats.map((r) => r.cle)).not.toContain(cleCandidat(BREST[2]!));
    expect(p.candidats.map((c) => c.nom)).toContain("COLINET");
  });

  it("signale un écart entre voix et exprimés sans écarter la commune", () => {
    const p = plan([general("29019", "0001", 428)], BREST.slice(0, 3));
    expect(p.ecarts).toEqual([
      { codeCommune: "29019", codeBureau: "0001", exprimes: 428, voix: 427 },
    ]);
    expect(p.tours).toHaveLength(1);
    expect(p.nonEtablis).toEqual([]);
  });

  it("met à part l'étranger, une commune disparue et des bureaux incomplets, jamais à zéro", () => {
    const p = plan(
      [
        general("ZZ001", "0001", 50),
        general("01039", "0001", 80),
        general("29019", "0001", 427),
        general("29019", "0002", 420),
      ],
      [
        candidat("ZZ001", "0001", 1, "A", 50),
        candidat("01039", "0001", 1, "A", 80),
        ...BREST.slice(0, 3),
      ]
    );
    expect(p.nonEtablis).toEqual(
      expect.arrayContaining([
        { codeCommune: "ZZ001", raison: "HORS_COMMUNES" },
        { codeCommune: "01039", raison: "COMMUNE_DISPARUE" },
        { codeCommune: "29019", raison: "BUREAUX_INCOMPLETS" },
      ])
    );
    expect(p.tours).toEqual([]);
    expect(p.resultats).toEqual([]);
  });

  it("distingue deux candidats au même panneau dans deux circonscriptions d'une commune", () => {
    const p = plan(
      [general("29019", "0001", 300)],
      [candidat("29019", "0001", 1, "COLINET", 100), candidat("29019", "0001", 1, "MARTIN", 200)]
    );
    expect(p.resultats).toHaveLength(2);
  });

  it("donne les cantons d'une commune partagée, dans l'ordre", () => {
    const dpmt = (bureau: string, canton: string) =>
      general("29019", bureau, 427, { idElection: "2021_dpmt_t1", codeCanton: canton });
    const p = plan(
      [dpmt("0001", "2908"), dpmt("0002", "2905"), dpmt("0003", "2908")],
      [
        candidat("29019", "0001", 1, "A", 427),
        candidat("29019", "0002", 1, "B", 427),
        candidat("29019", "0003", 1, "A", 427),
      ],
      "2021_dpmt_t1"
    );
    expect(p.tours[0]?.perimetres).toEqual(["2905", "2908"]);
  });

  it("garde le canton du bureau dans l'identité d'un binôme", () => {
    const dpmt = (bureau: string, canton: string) =>
      general("29019", bureau, 427, {
        idElection: "2021_dpmt_t1",
        codeCanton: canton,
        libelleCanton: `Brest-${Number(canton)}`,
      });
    const p = plan(
      [dpmt("0001", "05"), dpmt("0002", "06")],
      [
        candidat("29019", "0001", 1, "A", 427, { binome: "Mme A et M. B" }),
        candidat("29019", "0002", 1, "A", 427, { binome: "Mme A et M. B" }),
      ],
      "2021_dpmt_t1"
    );
    expect(p.candidats.map((c) => [c.perimetre, c.libellePerimetre])).toEqual([
      ["05", "Brest-5"],
      ["06", "Brest-6"],
    ]);
    expect(p.resultats).toHaveLength(2);
  });

  it("ne donne aucun périmètre pour un scrutin qui n'est pas découpé", () => {
    const p = plan(
      [general("29019", "0001", 427, { idElection: "2024_euro_t1" })],
      [candidat("29019", "0001", 5, "LISTE", 427)],
      "2024_euro_t1"
    );
    expect(p.tours[0]?.perimetres).toEqual([]);
  });
});
