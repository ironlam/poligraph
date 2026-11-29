import { Prisma } from "@/generated/prisma";
import { db } from "@/lib/db";
import { nameQueryTokens, normalizeNameQuery } from "./name-normalize";

export { nameQueryTokens, normalizeNameQuery };

/**
 * Recherche de personnes par le nom, partagée par toutes les surfaces publiques (recherche
 * globale, autocomplétion, listing /politiques, recherche avancée).
 *
 * Elle lit `Politician.searchName`, écrit par un trigger PostgreSQL avec la fonction
 * `search_name_normalize` (migration 20261129090000_politician_search_name) : nom complet,
 * nom compacté (« lepen ») et alias, en minuscules, sans accents ni ponctuation. La requête est
 * normalisée ici de la même façon, ce qui laisse l'index trigramme servir chaque comparaison.
 *
 * Deux passes, la seconde seulement si la première ne trouve rien :
 * 1. lexicale : chaque mot tapé apparaît dans le nom, dans n'importe quel ordre ;
 * 2. approchante : similarité trigramme stricte (opérateur `<<%`, seuil PostgreSQL 0,5), pour
 *    les fautes de frappe sur un nom propre (« melanchon », « bardela »).
 * La passe approchante ne s'ajoute pas aux résultats exacts : mélanger « Blanchon » à une liste
 * qui contient déjà « Mélenchon » ferait du bruit et fausserait les totaux du listing.
 */

/** Sous deux caractères, presque tous les noms correspondent. */
export const MIN_NAME_QUERY_LENGTH = 2;

/**
 * Le poids de la similarité face à `prominenceScore` (0 à 1 000) dans la passe approchante.
 * À 2 000, « philipot » donne Florian Philippot (0,73 × 2 000 + 414) avant Philippe Baptiste
 * (0,50 × 2 000 + 704) : la ressemblance au mot tapé prime, la notoriété départage.
 */
const SIMILARITY_WEIGHT = 2000;

export type NameMatchKind = "exact" | "approximate";

export type NameSearchOptions = {
  limit: number;
  /** Mandat en cours et parti non dissous : les sélecteurs qui ne proposent que des élus actifs. */
  activeOnly?: boolean;
};

export type NameSearchResult = {
  /** Ids dans l'ordre de pertinence. */
  ids: string[];
  /** "approximate" quand seule la similarité a trouvé : l'interface peut le signaler. */
  matchKind: NameMatchKind;
};

const PUBLISHED = Prisma.sql`p."publicationStatus" = 'PUBLISHED'`;

function activeOnlySql(activeOnly: boolean | undefined): Prisma.Sql {
  if (!activeOnly) return Prisma.empty;
  return Prisma.sql`
    AND EXISTS (SELECT 1 FROM "Mandate" m WHERE m."politicianId" = p.id AND m."isCurrent" = true)
    AND NOT EXISTS (
      SELECT 1 FROM "Party" party
      WHERE party.id = p."currentPartyId" AND party."dissolvedDate" IS NOT NULL
    )`;
}

/**
 * Rang lexical, du plus fort au plus faible :
 * 3. le nom commence par toute la requête (« jean luc mel », « marine ») ;
 * 2. chaque mot tapé commence un mot du nom (« melenchon jean », « le pen ») ;
 * 1. chaque mot tapé apparaît dans le nom.
 * À rang égal, la notoriété (`prominenceScore`) départage, puis l'ordre alphabétique.
 */
export function lexicalNameSql(
  normalized: string,
  tokens: string[]
): {
  where: Prisma.Sql;
  rank: Prisma.Sql;
} {
  const contains = Prisma.join(
    tokens.map((t) => Prisma.sql`p."searchName" LIKE ${`%${t}%`}`),
    " AND "
  );
  const wordStarts = Prisma.join(
    tokens.map((t) => Prisma.sql`(' ' || p."searchName") LIKE ${`% ${t}%`}`),
    " AND "
  );
  return {
    where: Prisma.sql`(${contains})`,
    rank: Prisma.sql`CASE
      WHEN p."searchName" LIKE ${`${normalized}%`} THEN 3
      WHEN ${wordStarts} THEN 2
      ELSE 1
    END`,
  };
}

async function searchLexical(
  normalized: string,
  tokens: string[],
  { limit, activeOnly }: NameSearchOptions
): Promise<string[]> {
  const { where, rank } = lexicalNameSql(normalized, tokens);
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT p.id
    FROM "Politician" p
    WHERE ${PUBLISHED}
      AND ${where}
      ${activeOnlySql(activeOnly)}
    ORDER BY ${rank} DESC, p."prominenceScore" DESC, p."lastName" ASC, p.id ASC
    LIMIT ${limit}
  `);
  return rows.map((r) => r.id);
}

async function searchApproximate(
  normalized: string,
  { limit, activeOnly }: NameSearchOptions
): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT p.id
    FROM "Politician" p
    WHERE ${PUBLISHED}
      AND ${normalized} <<% p."searchName"
      ${activeOnlySql(activeOnly)}
    ORDER BY strict_word_similarity(${normalized}, p."searchName") * ${Prisma.raw(String(SIMILARITY_WEIGHT))}
               + p."prominenceScore" DESC,
             p."lastName" ASC, p.id ASC
    LIMIT ${limit}
  `);
  return rows.map((r) => r.id);
}

/**
 * Ids des personnes publiées dont le nom correspond, les plus pertinentes d'abord.
 * Les appelants hydratent eux-mêmes les champs qu'ils affichent, en gardant cet ordre.
 */
export async function searchPoliticianIdsByName(
  rawQuery: string,
  options: NameSearchOptions
): Promise<NameSearchResult> {
  const normalized = normalizeNameQuery(rawQuery);
  const tokens = nameQueryTokens(normalized);
  if (normalized.length < MIN_NAME_QUERY_LENGTH || tokens.length === 0) {
    return { ids: [], matchKind: "exact" };
  }

  const exact = await searchLexical(normalized, tokens, options);
  if (exact.length > 0) return { ids: exact, matchKind: "exact" };

  return { ids: await searchApproximate(normalized, options), matchKind: "approximate" };
}

/**
 * Passe lexicale sous forme de filtre Prisma, pour les listings qui gardent leur propre tri,
 * leurs filtres et leur décompte : chaque mot tapé apparaît dans `searchName` (LIKE servi par
 * l'index trigramme). Aucun plafond d'ids, donc filtres, total et pagination portent sur toutes
 * les fiches qui correspondent. `null` sous deux caractères utiles.
 */
export function lexicalNameWhere(rawQuery: string): Prisma.PoliticianWhereInput | null {
  const normalized = normalizeNameQuery(rawQuery);
  const tokens = nameQueryTokens(normalized);
  if (normalized.length < MIN_NAME_QUERY_LENGTH || tokens.length === 0) return null;
  return { AND: tokens.map((t) => ({ searchName: { contains: t } })) };
}

/**
 * Passe approchante seule, pour un listing dont la passe lexicale n'a rien donné. Une faute de
 * frappe ne ramène qu'une poignée de noms proches : le plafond `limit` ne coupe rien d'utile.
 */
export async function searchApproximateNameIds(
  rawQuery: string,
  options: NameSearchOptions
): Promise<string[]> {
  const normalized = normalizeNameQuery(rawQuery);
  if (normalized.length < MIN_NAME_QUERY_LENGTH) return [];
  return searchApproximate(normalized, options);
}

/** Remet des lignes hydratées dans l'ordre des ids, en écartant celles qui ont disparu entre-temps. */
export function orderByIds<T extends { id: string }>(
  rows: readonly T[],
  ids: readonly string[]
): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)).filter((row): row is T => row !== undefined);
}
