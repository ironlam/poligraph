import { Prisma } from "@/generated/prisma";
import { getPublishedAffairSqlWhere } from "@/lib/affairs/public-filters";
import { listingIdsMatching, SEARCH_FIELDS } from "../engine";

/**
 * Périmètre de listing du moteur commun : la page ne cherche que ses propres objets. Renvoie des
 * ids à composer avec le filtre Prisma du listing (`{ id: { in: ids } }`), ou `null` quand la
 * saisie ne mérite aucun filtre. Un fichier par domaine, pour que chaque page n'importe que le
 * sien.
 */

/**
 * Affaires publiées dont le titre ou le nom de la personne concernée contient chaque mot :
 * « fillon » liste les affaires Fillon, et rien d'autre que des affaires.
 */
export function affairIdsMatching(search: string): Promise<string[] | null> {
  return listingIdsMatching(
    SEARCH_FIELDS.affairTitle,
    search,
    "text",
    (where) => Prisma.sql`
      SELECT a."id"
      FROM "Affair" a
      JOIN "Politician" pol ON pol."id" = a."politicianId"
      WHERE ${getPublishedAffairSqlWhere()}
        AND ${where}`
  );
}

/** Candidate ids only; callers must enforce the public dossier's minimum member count. */
export function affairCaseIdsMatching(search: string): Promise<string[] | null> {
  return listingIdsMatching(
    SEARCH_FIELDS.affairCaseTitle,
    search,
    "text",
    (where) => Prisma.sql`
    SELECT c."id" FROM "AffairCase" c WHERE ${where}`
  );
}
