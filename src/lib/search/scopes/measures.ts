import { Prisma } from "@/generated/prisma";
import { listingIdsMatching, SEARCH_FIELDS } from "../engine";

/**
 * Mesures publiées et non retirées d'une candidature dont le texte public contient chaque mot.
 * Au plus quelques milliers de lignes par candidature (2 008 pour la plus fournie, le 2026-12-25) :
 * le filtre `candidacyId` est indexé, le reste se calcule à la volée.
 */
export function candidacyMeasureIdsMatching(
  candidacyId: string,
  search: string
): Promise<string[] | null> {
  return listingIdsMatching(
    SEARCH_FIELDS.measureText,
    search,
    "text",
    (where) => Prisma.sql`
      SELECT m."id" FROM "Measure" m
      JOIN "MeasureRevision" mr ON mr."id" = m."publishedRevisionId"
      WHERE m."candidacyId" = ${candidacyId}
        AND m."publicationStatus" = 'PUBLISHED'
        AND m."withdrawnAt" IS NULL
        AND ${where}`
  );
}
