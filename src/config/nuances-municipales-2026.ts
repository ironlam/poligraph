/**
 * Grid of the 25 list nuances of the 2026 municipal election and their grouping by « blocs de
 * clivages », as set by the ministry of the Interior (circulaire du 2 février 2026, NOR
 * INTP2602966C, annexes 2 and 3). Labels are the « Signification » column of annex 2, word for
 * word. A nuance is attributed by the prefect to a list, in communes of 3,500 inhabitants and
 * more and in chefs-lieux d'arrondissement; it is neither the party of a person nor the label the
 * list declared (section 1 of the circulaire).
 *
 * Read 2026-12-28 on Légifrance and on the ministry's results site. The Conseil d'État upheld the
 * grouping on 2026-02-27 (n° 512694).
 */

/** The six blocs of annex 3, in the order of the circulaire. */
export type BlocClivage = "EXG" | "GAU" | "DIV" | "CENT" | "DTE" | "EXD";

/**
 * The five blocs drawn on the left-right scale. « DIV » (divers, régionalistes) stays off it: on a
 * scale its place between « gauche » and « centre » would read as a position it does not mean.
 */
export const BLOCS_AXE = [
  "EXG",
  "GAU",
  "CENT",
  "DTE",
  "EXD",
] as const satisfies readonly BlocClivage[];

export const BLOC_LABELS: Record<BlocClivage, string> = {
  EXG: "Extrême gauche",
  GAU: "Gauche",
  DIV: "Divers",
  CENT: "Centre",
  DTE: "Droite",
  EXD: "Extrême droite",
};

export interface NuanceListe {
  /** « Signification » in annex 2. */
  libelle: string;
  bloc: BlocClivage;
}

export const NUANCES_LISTES_2026: Readonly<Record<string, NuanceListe>> = {
  LEXG: { libelle: "Extrême gauche", bloc: "EXG" },
  LFI: { libelle: "La France insoumise", bloc: "EXG" },
  LCOM: { libelle: "Parti communiste français", bloc: "GAU" },
  LSOC: { libelle: "Parti socialiste", bloc: "GAU" },
  LVEC: { libelle: "Les Écologistes", bloc: "GAU" },
  LUG: { libelle: "Union de la gauche", bloc: "GAU" },
  LDVG: { libelle: "Divers gauche", bloc: "GAU" },
  LECO: { libelle: "Écologiste", bloc: "GAU" },
  LREG: { libelle: "Régionalistes", bloc: "DIV" },
  LDIV: { libelle: "Divers", bloc: "DIV" },
  LREN: { libelle: "Renaissance", bloc: "CENT" },
  LMDM: { libelle: "MoDem", bloc: "CENT" },
  LHOR: { libelle: "Horizons", bloc: "CENT" },
  LUDI: { libelle: "Union des démocrates et indépendants", bloc: "CENT" },
  LUC: { libelle: "Union du centre", bloc: "CENT" },
  LDVC: { libelle: "Divers centre", bloc: "CENT" },
  LLR: { libelle: "Les Républicains", bloc: "DTE" },
  LUD: { libelle: "Union de la droite", bloc: "DTE" },
  LDVD: { libelle: "Divers droite", bloc: "DTE" },
  LDSV: { libelle: "Droite souverainiste", bloc: "DTE" },
  LUDR: { libelle: "Union des droites pour la République", bloc: "EXD" },
  LRN: { libelle: "Rassemblement national", bloc: "EXD" },
  LREC: { libelle: "Reconquête", bloc: "EXD" },
  LUXD: { libelle: "Union de l'extrême droite", bloc: "EXD" },
  LEXD: { libelle: "Extrême droite", bloc: "EXD" },
};

/** Population from which the prefect attributes a nuance (chefs-lieux d'arrondissement aside). */
export const NUANCE_SEUIL_POPULATION = 3500;

export const NUANCES_2026_SOURCES = {
  circulaire: {
    label: "Circulaire du 2 février 2026 sur l'attribution des nuances (Légifrance)",
    url: "https://www.legifrance.gouv.fr/circulaire/id/45645",
  },
  referentiel: {
    label: "Nuances de listes, municipales 2026 (ministère de l'Intérieur)",
    url: "https://www.resultats-elections.interieur.gouv.fr/municipales2026/referentiel.html",
  },
} as const;

/** The nuance of a code, or null for a code outside the 2026 grid (never guessed). */
export function nuanceListe2026(code: string | null | undefined): NuanceListe | null {
  if (!code) return null;
  return NUANCES_LISTES_2026[code] ?? null;
}

export interface NuanceAffichee {
  code: string;
  libelle: string;
}

/**
 * The official code of a 2026 list with its meaning in the grid, for display. Anything outside the
 * grid (a party acronym written by an older import, an unknown code) gives null: never a guess.
 */
export function nuanceAffichee2026(code: string | null | undefined): NuanceAffichee | null {
  const trimmed = code?.trim();
  const nuance = nuanceListe2026(trimmed);
  if (!nuance || !trimmed) return null;
  return { code: trimmed, libelle: nuance.libelle };
}

/** Display name of a label counted on the municipales map: the grid's meaning, else the label. */
export function nuanceLabel(label: string | null): string | null {
  if (!label) return null;
  return nuanceListe2026(label)?.libelle ?? label;
}
