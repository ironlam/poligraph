import type { HATVPCSV } from "./types";

/**
 * Which stored declarations the HATVP still publishes, as pure rules.
 *
 * The HATVP withdraws a declaration some time after the mandate ends, and a filing can leave the
 * published list. Such a row is never deleted here: it is dated on the day a run notices, and the
 * date is lifted if the declaration comes back.
 *
 * A row is dated only when the run can tell. It cannot for a person it did not identify and for
 * whom this site holds no HATVP identifier, nor for a page it refuses to write to: silence about
 * someone is not a withdrawal.
 */

export type StoredDeclaration = {
  id: string;
  politicianId: string;
  type: string;
  year: number;
  hatvpUrl: string;
  pdfUrl: string | null;
  unpublishedAt: Date | null;
};

export type PublicationEvidence = {
  /** `declarationKey` of every declaration this run plans for an identified declarant. */
  planned: ReadonlySet<string>;
  /** File names of every document the HATVP lists as published, whoever the declarant. */
  publishedFiles: ReadonlySet<string>;
  /** Politicians the run can speak for: identified this run, or known to the HATVP by an id. */
  judged: ReadonlySet<string>;
};

export function declarationKey(politicianId: string, type: string, year: number): string {
  return `${politicianId}|${type}|${year}`;
}

const fileName = (url: string | null): string | null => url?.split("/").pop() || null;

/** Every published file of the list: the PDF and the open data file of each published row. */
export function publishedFileNames(
  published: ReadonlyArray<Pick<HATVPCSV, "nom_fichier" | "open_data">>
): Set<string> {
  const files = new Set<string>();
  for (const row of published) {
    if (row.nom_fichier) files.add(row.nom_fichier);
    if (row.open_data) files.add(row.open_data);
  }
  return files;
}

function isStillPublished(declaration: StoredDeclaration, evidence: PublicationEvidence): boolean {
  if (
    evidence.planned.has(
      declarationKey(declaration.politicianId, declaration.type, declaration.year)
    )
  ) {
    return true;
  }
  // The year of a row can move with a later amendment: the document itself settles it.
  for (const file of [fileName(declaration.pdfUrl), fileName(declaration.hatvpUrl)]) {
    if (file && evidence.publishedFiles.has(file)) return true;
  }
  return false;
}

/**
 * Above this share of the declarations still held as published, a run dates nothing and fails.
 * The HATVP withdraws declarations a few at a time; a list that drops this many at once is empty,
 * truncated or reshaped, which the identity threshold cannot see (no declarant, no miss).
 */
export const MAX_WITHDRAWN_RATE = 0.4;

/** Share of the declarations held as published that a run is about to date as withdrawn. */
export function withdrawnRate(withdrawn: number, heldAsPublished: number): number {
  if (heldAsPublished === 0) return 0;
  return withdrawn / heldAsPublished;
}

/**
 * Ids to date as withdrawn, ids whose date must be lifted because the HATVP lists them again, and
 * how many declarations the run could judge that were held as published.
 */
export function diffPublication(
  declarations: readonly StoredDeclaration[],
  evidence: PublicationEvidence
): { withdrawn: string[]; restored: string[]; heldAsPublished: number } {
  const withdrawn: string[] = [];
  const restored: string[] = [];
  let heldAsPublished = 0;
  for (const declaration of declarations) {
    if (!evidence.judged.has(declaration.politicianId)) continue;
    if (declaration.unpublishedAt === null) heldAsPublished++;
    const published = isStillPublished(declaration, evidence);
    if (!published && declaration.unpublishedAt === null) withdrawn.push(declaration.id);
    else if (published && declaration.unpublishedAt !== null) restored.push(declaration.id);
  }
  return { withdrawn, restored, heldAsPublished };
}
