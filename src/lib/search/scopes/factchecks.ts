import { Prisma } from "@/generated/prisma";
import { getPublicFactCheckSqlWhere } from "@/lib/api/public-contract";
import { listingIdsMatching, SEARCH_FIELDS } from "../engine";

/**
 * Périmètre de listing du moteur commun : la page ne cherche que ses propres objets. Renvoie des
 * ids à composer avec le filtre Prisma du listing (`{ id: { in: ids } }`), ou `null` quand la
 * saisie ne mérite aucun filtre. Un fichier par domaine, pour que chaque page n'importe que le
 * sien.
 */

/** Fact-checks dont le titre contient chaque mot. Publiés et de source autorisée seulement. */
export function factCheckIdsMatching(search: string): Promise<string[] | null> {
  return listingIdsMatching(
    SEARCH_FIELDS.factCheckTitle,
    search,
    "text",
    (where) => Prisma.sql`
      SELECT fc."id" FROM "FactCheck" fc
      WHERE ${getPublicFactCheckSqlWhere()} AND ${where}`
  );
}
