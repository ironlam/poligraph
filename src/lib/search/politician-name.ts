import { Prisma, type MandateType } from "@/generated/prisma";
import { db } from "@/lib/db";
import { nameQueryTokens, normalizeNameQuery } from "./name-normalize";
import { approximateMatch, lexicalMatch, SEARCH_FIELDS, WORD_START_MAX_LENGTH } from "./engine";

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
  /** Optional eligible people, scoped by the caller before ranking and limiting. */
  candidateIds?: readonly string[];
  /** Mandat en cours d'un de ces types (députés et sénateurs pour la recherche du Parlement). */
  currentMandateTypes?: readonly MandateType[];
};

export type NameSearchResult = {
  /** Ids dans l'ordre de pertinence. */
  ids: string[];
  /** "approximate" quand seule la similarité a trouvé : l'interface peut le signaler. */
  matchKind: NameMatchKind;
};

const PUBLISHED = Prisma.sql`p."publicationStatus" = 'PUBLISHED'`;

function filtersSql({
  activeOnly,
  currentMandateTypes,
  candidateIds,
}: NameSearchOptions): Prisma.Sql {
  const candidates =
    candidateIds === undefined
      ? Prisma.empty
      : candidateIds.length
        ? Prisma.sql`AND p.id IN (${Prisma.join(candidateIds)})`
        : Prisma.sql`AND false`;
  return Prisma.sql`${activeOnlySql(activeOnly)} ${currentMandateSql(currentMandateTypes)} ${candidates}`;
}

/** Mandat en cours d'un de ces types : la recherche du Parlement ne propose que des élus siégeant. */
function currentMandateSql(types: readonly MandateType[] | undefined): Prisma.Sql {
  if (!types || types.length === 0) return Prisma.empty;
  return Prisma.sql`
    AND EXISTS (
      SELECT 1 FROM "Mandate" m
      WHERE m."politicianId" = p.id AND m."isCurrent" = true
        AND m."type"::text IN (${Prisma.join(types)})
    )`;
}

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
 * Passe lexicale du moteur commun (`lexicalMatch`) sur `searchName` : chaque mot tapé apparaît
 * dans le nom, un mot de trois lettres ou moins au début d'un mot. À rang égal, la notoriété
 * (`prominenceScore`) départage, puis l'ordre alphabétique.
 */
export function lexicalNameSql(
  normalized: string,
  tokens: string[]
): {
  where: Prisma.Sql;
  rank: Prisma.Sql;
} {
  return lexicalMatch(SEARCH_FIELDS.politicianName, { normalized, tokens });
}

async function searchLexical(
  normalized: string,
  tokens: string[],
  options: NameSearchOptions
): Promise<string[]> {
  const { where, rank } = lexicalNameSql(normalized, tokens);
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT p.id
    FROM "Politician" p
    WHERE ${PUBLISHED}
      AND ${where}
      ${filtersSql(options)}
    ORDER BY ${rank} DESC, p."prominenceScore" DESC, p."lastName" ASC, p.id ASC
    LIMIT ${options.limit}
  `);
  return rows.map((r) => r.id);
}

async function searchApproximate(
  normalized: string,
  options: NameSearchOptions
): Promise<string[]> {
  const { where, score } = approximateMatch(SEARCH_FIELDS.politicianName, {
    normalized,
    tokens: nameQueryTokens(normalized),
  });
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT p.id
    FROM "Politician" p
    WHERE ${PUBLISHED}
      AND ${where}
      ${filtersSql(options)}
    ORDER BY ${score} * ${Prisma.raw(String(SIMILARITY_WEIGHT))} + p."prominenceScore" DESC,
             p."lastName" ASC, p.id ASC
    LIMIT ${options.limit}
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
  if (
    normalized.length < MIN_NAME_QUERY_LENGTH ||
    tokens.length === 0 ||
    options.candidateIds?.length === 0
  ) {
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
  return {
    AND: tokens.map((t) => {
      if (t.length > WORD_START_MAX_LENGTH) return { searchName: { contains: t } };
      // Même règle que la passe lexicale SQL : un mot court commence un mot du nom.
      return { OR: [{ searchName: { startsWith: t } }, { searchName: { contains: ` ${t}` } }] };
    }),
  };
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
