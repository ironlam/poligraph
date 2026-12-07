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

/** Ids to date as withdrawn, and ids whose date must be lifted because the HATVP lists them again. */
export function diffPublication(
  declarations: readonly StoredDeclaration[],
  evidence: PublicationEvidence
): { withdrawn: string[]; restored: string[] } {
  const withdrawn: string[] = [];
  const restored: string[] = [];
  for (const declaration of declarations) {
    if (!evidence.judged.has(declaration.politicianId)) continue;
    const published = isStillPublished(declaration, evidence);
    if (!published && declaration.unpublishedAt === null) withdrawn.push(declaration.id);
    else if (published && declaration.unpublishedAt !== null) restored.push(declaration.id);
  }
  return { withdrawn, restored };
}
