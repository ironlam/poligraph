import type { LigneCandidatBureau, LigneGeneraleBureau } from "@/lib/api/elections-agregees";

/**
 * Plan of the aggregated results import (Territoires v2, lot D): polling stations summed by
 * commune, totals checked, communes that cannot be shown set apart with their reason. Pure: the
 * importer feeds the rows group by group and writes what `conclure` returns.
 *
 * Measured on 2026-11-29 over the seven rounds of 2021 and 2024: every station of the candidates
 * table has its turnout row and the reverse, and the votes of the candidates add up to the votes
 * cast everywhere but six stations of the 2024 legislative election (one or two votes, Paris
 * included). The ministry's own final file carries the same gaps: they are reported, never
 * corrected and never a reason to hide a commune.
 */

/** A candidate, list or pair as the ballot of one department names it. */
export interface IdentiteCandidat {
  cle: string;
  codeDepartement: string;
  noPanneau: number;
  nom: string | null;
  prenom: string | null;
  liste: string | null;
  libelleAbregeListe: string | null;
  libelleEtenduListe: string | null;
  nomTeteListe: string | null;
  binome: string | null;
  /**
   * Canton (departmental) or constituency (legislative) of the stations where the candidate
   * stands, read from the turnout rows: they must be added before the candidates.
   */
  perimetre: string | null;
  libellePerimetre: string | null;
  /** Nuance given by the ministry of the Interior. */
  nuance: string | null;
}

export interface TourCommune {
  codeCommune: string;
  inscrits: number;
  votants: number;
  blancs: number;
  nuls: number;
  exprimes: number;
  /**
   * Constituencies (legislative) or cantons (departmental) the stations of the commune belong
   * to, sorted. Null when the source does not give them (legislative 2024); empty for an election
   * that is not cut that way. More than one: the commune is shared, no elected member follows.
   */
  perimetres: string[] | null;
}

export interface ResultatCommune {
  codeCommune: string;
  cle: string;
  voix: number;
}

export type RaisonNonEtabli =
  /** French people abroad (ZZ…) and overseas collectivities outside the commune register (ZX…). */
  | "HORS_COMMUNES"
  /** Code absent from the commune register: merged or split since the election. */
  | "COMMUNE_DISPARUE"
  /** Candidate rows for a station without its turnout row, or the reverse. */
  | "BUREAUX_INCOMPLETS";

export interface PlanAgrege {
  idElection: string;
  tours: TourCommune[];
  /** Votes above zero only: a candidate missing from a commune got no vote there. */
  resultats: ResultatCommune[];
  candidats: IdentiteCandidat[];
  nonEtablis: Array<{ codeCommune: string; raison: RaisonNonEtabli }>;
  /** Stations where the candidates' votes do not add up to the votes cast, as published. */
  ecarts: Array<{ codeCommune: string; codeBureau: string; exprimes: number; voix: number }>;
}

interface Participation {
  inscrits: number;
  votants: number;
  blancs: number;
  nuls: number;
  exprimes: number;
}

export interface Agregation {
  idElection: string;
  /** "legi" | "dpmt" | …: which code of the turnout row draws the perimeter. */
  type: string;
  bureaux: Map<
    string,
    Participation & {
      codeCommune: string;
      perimetre: string | null;
      libellePerimetre: string | null;
    }
  >;
  voixParBureau: Map<string, number>;
  candidats: Map<string, IdentiteCandidat>;
  /** codeCommune → candidate key → votes. */
  voix: Map<string, Map<string, number>>;
}

const cleBureau = (codeCommune: string, codeBureau: string) => `${codeCommune}|${codeBureau}`;

/**
 * Panel numbers restart in each constituency, canton or region, and a commune can be shared:
 * the panel alone does not name a candidate. With the names it does, inside one department.
 */
export function cleCandidat(l: LigneCandidatBureau): string {
  return [l.codeDepartement, l.noPanneau, l.nom, l.prenom, l.liste, l.binome].join("|");
}

export function creerAgregation(idElection: string): Agregation {
  return {
    idElection,
    type: idElection.split("_")[1] ?? "",
    bureaux: new Map(),
    voixParBureau: new Map(),
    candidats: new Map(),
    voix: new Map(),
  };
}

export function ajouterGeneraux(a: Agregation, lignes: LigneGeneraleBureau[]): void {
  for (const l of lignes) {
    const perimetre =
      a.type === "legi" ? l.codeCirconscription : a.type === "dpmt" ? l.codeCanton : null;
    a.bureaux.set(cleBureau(l.codeCommune, l.codeBureau), {
      codeCommune: l.codeCommune,
      perimetre,
      libellePerimetre: a.type === "dpmt" ? l.libelleCanton : null,
      inscrits: l.inscrits,
      votants: l.votants,
      blancs: l.blancs,
      nuls: l.nuls,
      exprimes: l.exprimes,
    });
  }
}

export function ajouterCandidats(a: Agregation, lignes: LigneCandidatBureau[]): void {
  for (const l of lignes) {
    const bureau = cleBureau(l.codeCommune, l.codeBureau);
    a.voixParBureau.set(bureau, (a.voixParBureau.get(bureau) ?? 0) + l.voix);
    const b = a.bureaux.get(bureau);
    // Panel numbers restart in each canton: the canton is part of who the candidate is.
    const cle = `${cleCandidat(l)}|${b?.perimetre ?? ""}`;
    if (!a.candidats.has(cle)) {
      a.candidats.set(cle, {
        cle,
        codeDepartement: l.codeDepartement,
        noPanneau: l.noPanneau,
        nom: l.nom,
        prenom: l.prenom,
        liste: l.liste,
        libelleAbregeListe: l.libelleAbregeListe,
        libelleEtenduListe: l.libelleEtenduListe,
        nomTeteListe: l.nomTeteListe,
        binome: l.binome,
        perimetre: b?.perimetre ?? null,
        libellePerimetre: b?.libellePerimetre ?? null,
        nuance: l.nuance,
      });
    }
    if (l.voix === 0) continue;
    let commune = a.voix.get(l.codeCommune);
    if (!commune) a.voix.set(l.codeCommune, (commune = new Map()));
    commune.set(cle, (commune.get(cle) ?? 0) + l.voix);
  }
}

/** `communesConnues`: codes of the commune register (`Commune.id`). */
export function conclure(a: Agregation, communesConnues: ReadonlySet<string>): PlanAgrege {
  const raisons = new Map<string, RaisonNonEtabli>();
  const ecarts: PlanAgrege["ecarts"] = [];
  const parCommune = new Map<string, TourCommune & { sansPerimetre: boolean }>();

  for (const [bureau, b] of a.bureaux) {
    const voix = a.voixParBureau.get(bureau);
    if (voix === undefined) raisons.set(b.codeCommune, "BUREAUX_INCOMPLETS");
    else if (voix !== b.exprimes) {
      const codeBureau = bureau.slice(b.codeCommune.length + 1);
      ecarts.push({ codeCommune: b.codeCommune, codeBureau, exprimes: b.exprimes, voix });
    }
    let c = parCommune.get(b.codeCommune);
    if (!c) {
      c = {
        codeCommune: b.codeCommune,
        inscrits: 0,
        votants: 0,
        blancs: 0,
        nuls: 0,
        exprimes: 0,
        perimetres: [],
        sansPerimetre: false,
      };
      parCommune.set(b.codeCommune, c);
    }
    c.inscrits += b.inscrits;
    c.votants += b.votants;
    c.blancs += b.blancs;
    c.nuls += b.nuls;
    c.exprimes += b.exprimes;
    if (b.perimetre === null) c.sansPerimetre = true;
    else if (!c.perimetres!.includes(b.perimetre)) c.perimetres!.push(b.perimetre);
  }
  for (const bureau of a.voixParBureau.keys()) {
    if (!a.bureaux.has(bureau)) raisons.set(bureau.split("|")[0]!, "BUREAUX_INCOMPLETS");
  }
  for (const code of new Set([...parCommune.keys(), ...a.voix.keys()])) {
    if (raisons.has(code)) continue;
    if (/^Z/.test(code)) raisons.set(code, "HORS_COMMUNES");
    else if (!communesConnues.has(code)) raisons.set(code, "COMMUNE_DISPARUE");
  }

  const decoupe = a.type === "legi" || a.type === "dpmt";
  const tours: TourCommune[] = [];
  for (const { sansPerimetre, ...c } of parCommune.values()) {
    if (raisons.has(c.codeCommune)) continue;
    const perimetres = !decoupe ? [] : sansPerimetre ? null : c.perimetres!.sort();
    tours.push({ ...c, perimetres });
  }
  const resultats: ResultatCommune[] = [];
  for (const [codeCommune, parCandidat] of a.voix) {
    if (raisons.has(codeCommune)) continue;
    for (const [cle, voix] of parCandidat) resultats.push({ codeCommune, cle, voix });
  }

  return {
    idElection: a.idElection,
    tours,
    resultats,
    candidats: [...a.candidats.values()],
    nonEtablis: [...raisons].map(([codeCommune, raison]) => ({ codeCommune, raison })),
    ecarts,
  };
}
