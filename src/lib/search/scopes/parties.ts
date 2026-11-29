import { Prisma } from "@/generated/prisma";
import { getPublicPartySqlWhere } from "@/lib/api/public-contract";
import { listingIdsMatching, SEARCH_FIELDS } from "../engine";
import { normalizePartyQuery, partySlugsForAlias } from "../party-query";

/**
 * Périmètre de listing du moteur commun : la page ne cherche que ses propres objets. Renvoie des
 * ids à composer avec le filtre Prisma du listing (`{ id: { in: ids } }`), ou `null` quand la
 * saisie ne mérite aucun filtre. Un fichier par domaine, pour que chaque page n'importe que le
 * sien.
 */

/**
 * Partis dont le nom ou le sigle contient chaque mot, ou dont un nom usuel
 * (config/party-search-aliases) est exactement la saisie : « insoumis », « ps », « partie
 * socialiste ». Partis publics seulement.
 */
export function partyIdsMatching(search: string): Promise<string[] | null> {
  const aliasSlugs = partySlugsForAlias(search);
  let alias = Prisma.sql`false`;
  if (aliasSlugs.length > 0) alias = Prisma.sql`p."slug" IN (${Prisma.join(aliasSlugs)})`;
  return listingIdsMatching(
    SEARCH_FIELDS.partyName,
    normalizePartyQuery(search),
    "name",
    (where) => Prisma.sql`
      SELECT p."id" FROM "Party" p
      WHERE ${getPublicPartySqlWhere()} AND (${where} OR ${alias})`
  );
}
