import * as zlib from "node:zlib";
import {
  asyncBufferFromUrl,
  parquetMetadataAsync,
  parquetReadObjects,
  type AsyncBuffer,
  type Compressors,
  type FileMetaData,
} from "hyparquet";

/**
 * Reader of « Données des élections agrégées » (data.gouv.fr, slug `donnees-des-elections-agregees`,
 * Licence Ouverte 2.0), Territoires v2 lot D. One row per polling station, every election since
 * 1999 in one Parquet file per table.
 *
 * The files are never read whole. The CSV is not sorted by election (a 2.4 GB scan per import);
 * the Parquet is cut in row groups that mostly hold one election each, measured on 2026-11-29:
 * 172 of 223 groups of the candidates table carry a single `id_election`. The reader keeps the
 * groups whose min/max statistics can hold the election, fetches them by HTTP range requests, and
 * hands them over one group at a time (about 125 000 rows at most).
 */

export const ELECTIONS_AGREGEES_URLS = {
  candidats:
    "https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/elections/candidats_results.parquet",
  general: "https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/elections/general_results.parquet",
} as const;

export type TableAgregee = keyof typeof ELECTIONS_AGREGEES_URLS;

/** `2024_legi_t1`: year, election kind, round. */
export const ID_ELECTION = /^\d{4}_(?:pres|legi|euro|regi|dpmt|cant|muni)_t[12]$/;

/** One candidate (or list, or pair) in one polling station. */
export interface LigneCandidatBureau {
  idElection: string;
  codeDepartement: string;
  codeCommune: string;
  codeBureau: string;
  noPanneau: number;
  voix: number;
  /** Nuance given by the ministry of the Interior, never chosen by the candidate. */
  nuance: string | null;
  nom: string | null;
  prenom: string | null;
  liste: string | null;
  libelleAbregeListe: string | null;
  /** The only name of a European list: `liste` and `nom_tete_liste` are empty in 2024. */
  libelleEtenduListe: string | null;
  nomTeteListe: string | null;
  binome: string | null;
}

/** Turnout of one polling station. */
export interface LigneGeneraleBureau {
  idElection: string;
  codeDepartement: string;
  codeCommune: string;
  codeBureau: string;
  /** Empty for every station of the 2024 legislative election (measured 2026-11-29). */
  codeCirconscription: string | null;
  codeCanton: string | null;
  /** Official name of the canton: "Brest-1". */
  libelleCanton: string | null;
  inscrits: number;
  votants: number;
  blancs: number;
  nuls: number;
  exprimes: number;
}

const COLONNES = {
  candidats: [
    "id_election",
    "code_departement",
    "code_commune",
    "code_bv",
    "no_panneau",
    "voix",
    "nuance",
    "nom",
    "prenom",
    "liste",
    "libelle_abrege_liste",
    "libelle_etendu_liste",
    "nom_tete_liste",
    "binome",
  ],
  general: [
    "id_election",
    "code_departement",
    "code_commune",
    "code_bv",
    "code_circonscription",
    "code_canton",
    "libelle_canton",
    "inscrits",
    "votants",
    "blancs",
    "nuls",
    "exprimes",
  ],
} as const satisfies Record<TableAgregee, readonly string[]>;

export class ElectionsAgregeesError extends Error {
  constructor(
    public kind: "REQUETE" | "RESEAU" | "SCHEMA" | "REPONSE",
    message: string,
    options?: { cause?: unknown }
  ) {
    super(message, options);
    this.name = "ElectionsAgregeesError";
  }
}

/** The files are ZSTD-compressed (DuckDB 1.4.1); Node decodes zstd natively from 22.15. */
function compressors(): Compressors {
  const decompress = (zlib as unknown as { zstdDecompressSync?: (input: Uint8Array) => Buffer })
    .zstdDecompressSync;
  if (!decompress) {
    throw new ElectionsAgregeesError(
      "REQUETE",
      `Node ${process.version} ne décode pas zstd : il faut Node 22.15 ou plus récent.`
    );
  }
  return { ZSTD: (input) => new Uint8Array(decompress(input)) };
}

export type RowRange = { rowStart: number; rowEnd: number };

/**
 * Row ranges of the groups that can hold `idElection`, from the min/max statistics of the
 * `id_election` column. A group without statistics is kept: reading too much is safe, skipping
 * a group is not.
 */
export function blocsDuScrutin(metadata: FileMetaData, idElection: string): RowRange[] {
  const blocs: RowRange[] = [];
  let rowStart = 0;
  for (const groupe of metadata.row_groups) {
    const rowEnd = rowStart + Number(groupe.num_rows);
    const colonne = groupe.columns.find((c) => c.meta_data?.path_in_schema[0] === "id_election");
    const stats = colonne?.meta_data?.statistics;
    const min = stats?.min_value ?? stats?.min;
    const max = stats?.max_value ?? stats?.max;
    const peutContenir =
      typeof min !== "string" ||
      typeof max !== "string" ||
      (min <= idElection && idElection <= max);
    if (peutContenir) blocs.push({ rowStart, rowEnd });
    rowStart = rowEnd;
  }
  return blocs;
}

const texte = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

function entier(v: unknown, colonne: string): number {
  const n = typeof v === "bigint" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isInteger(n)) {
    throw new ElectionsAgregeesError(
      "REPONSE",
      `Valeur non entière dans ${colonne} : ${String(v)}`
    );
  }
  return n;
}

/**
 * Overseas departments under the ministry's former letter codes. The 2024 legislative round 2
 * writes them so (measured 2026-11-29) while round 1 and every other file write 971, 972…; the
 * commune codes stay right in both.
 */
const DEPARTEMENTS_LETTRES: Record<string, string> = {
  ZA: "971",
  ZB: "972",
  ZC: "973",
  ZD: "974",
  ZM: "976",
  ZN: "988",
  ZP: "987",
  ZS: "975",
  ZW: "986",
};

export const departementCanonique = (code: string): string => DEPARTEMENTS_LETTRES[code] ?? code;

function code(v: unknown, colonne: string): string {
  const s = texte(v);
  if (!s) throw new ElectionsAgregeesError("REPONSE", `Code vide dans ${colonne}`);
  return s;
}

const LECTEURS = {
  candidats: (r: Record<string, unknown>): LigneCandidatBureau => ({
    idElection: code(r.id_election, "id_election"),
    codeDepartement: departementCanonique(code(r.code_departement, "code_departement")),
    codeCommune: code(r.code_commune, "code_commune"),
    codeBureau: code(r.code_bv, "code_bv"),
    noPanneau: entier(r.no_panneau, "no_panneau"),
    voix: entier(r.voix, "voix"),
    nuance: texte(r.nuance),
    nom: texte(r.nom),
    prenom: texte(r.prenom),
    liste: texte(r.liste),
    libelleAbregeListe: texte(r.libelle_abrege_liste),
    libelleEtenduListe: texte(r.libelle_etendu_liste),
    nomTeteListe: texte(r.nom_tete_liste),
    binome: texte(r.binome),
  }),
  general: (r: Record<string, unknown>): LigneGeneraleBureau => ({
    idElection: code(r.id_election, "id_election"),
    codeDepartement: departementCanonique(code(r.code_departement, "code_departement")),
    codeCommune: code(r.code_commune, "code_commune"),
    codeBureau: code(r.code_bv, "code_bv"),
    codeCirconscription: texte(r.code_circonscription),
    codeCanton: texte(r.code_canton),
    libelleCanton: texte(r.libelle_canton),
    inscrits: entier(r.inscrits, "inscrits"),
    votants: entier(r.votants, "votants"),
    blancs: entier(r.blancs, "blancs"),
    nuls: entier(r.nuls, "nuls"),
    exprimes: entier(r.exprimes, "exprimes"),
  }),
} satisfies { [T in TableAgregee]: (r: Record<string, unknown>) => unknown };

type Ligne<T extends TableAgregee> = ReturnType<(typeof LECTEURS)[T]>;

export interface LectureOptions {
  /** Local copy or test fixture; the published file otherwise. */
  file?: AsyncBuffer;
  /** Base delay between two attempts on one row group; tests pass 0. */
  retryDelayMs?: number;
}

/** Attempts per row group: the object store dropped one range request out of ~40 on 2026-11-29. */
const TENTATIVES = 3;

/**
 * Rows of one election, one row group at a time. The structure of the files changed in January
 * 2026: a missing column stops the read before any row is handed over.
 */
export async function* lireBureaux<T extends TableAgregee>(
  table: T,
  idElection: string,
  options: LectureOptions = {}
): AsyncGenerator<Ligne<T>[]> {
  if (!ID_ELECTION.test(idElection)) {
    throw new ElectionsAgregeesError("REQUETE", `Identifiant de scrutin invalide : ${idElection}`);
  }
  const url = ELECTIONS_AGREGEES_URLS[table];
  let file: AsyncBuffer;
  let metadata: FileMetaData;
  try {
    file = options.file ?? (await asyncBufferFromUrl({ url }));
    metadata = await parquetMetadataAsync(file);
  } catch (error) {
    throw new ElectionsAgregeesError("RESEAU", `Lecture impossible de ${url}`, { cause: error });
  }

  const presentes = new Set(metadata.schema.map((s) => s.name));
  const manquantes = COLONNES[table].filter((c) => !presentes.has(c));
  if (manquantes.length > 0) {
    throw new ElectionsAgregeesError(
      "SCHEMA",
      `Colonnes absentes de la table ${table} : ${manquantes.join(", ")}. La structure du jeu a changé.`
    );
  }

  const lire = LECTEURS[table] as (r: Record<string, unknown>) => Ligne<T>;
  for (const { rowStart, rowEnd } of blocsDuScrutin(metadata, idElection)) {
    let lignes: Record<string, unknown>[] | null = null;
    for (let tentative = 1; lignes === null; tentative++) {
      try {
        lignes = await parquetReadObjects({
          file,
          metadata,
          rowStart,
          rowEnd,
          columns: [...COLONNES[table]],
          filter: { id_election: { $eq: idElection } },
          compressors: compressors(),
        });
      } catch (error) {
        if (error instanceof ElectionsAgregeesError) throw error;
        if (tentative >= TENTATIVES) {
          throw new ElectionsAgregeesError(
            "RESEAU",
            `Lecture des lignes ${rowStart} à ${rowEnd} de ${url} impossible après ${TENTATIVES} essais`,
            { cause: error }
          );
        }
        await new Promise((r) => setTimeout(r, (options.retryDelayMs ?? 1000) * tentative));
      }
    }
    if (lignes.length > 0) yield lignes.map(lire);
  }
}
