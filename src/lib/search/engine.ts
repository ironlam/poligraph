import { Prisma } from "@/generated/prisma";
import { db } from "@/lib/db";
import { nameQueryTokens, normalizeNameQuery, STOP_WORDS } from "./name-normalize";

/**
 * Moteur de recherche commun du site.
 *
 * Il unifie la façon de chercher, pas ce que chaque page montre. Chaque surface (barre globale,
 * recherche du Parlement, listings des affaires, des fact-checks, des partis, des communes) garde
 * sa requête, son périmètre et ses règles de publication ; elle demande ici trois choses :
 * - la forme normalisée de la saisie (minuscules, sans accents ni ponctuation), la même que
 *   `public.search_name_normalize` côté PostgreSQL ;
 * - le prédicat et le rang lexicaux sur un champ du registre `SEARCH_FIELDS` ;
 * - la passe approchante (fautes de frappe), lancée seulement si la passe lexicale ne trouve rien.
 *
 * Chaque champ du registre est l'expression exacte d'un index trigramme GIN (migration
 * 20261129120000_search_text_indexes) ou porte sur une petite table : la comparaison reste servie
 * par l'index, là où `unaccent(col) ILIKE` balayait toute la table à chaque frappe.
 */

/** Sous deux caractères utiles, presque tout correspond : aucune requête. */
export const MIN_QUERY_LENGTH = 2;

/**
 * Un mot de trois lettres ou moins doit commencer un mot du champ : « lfi » ne doit pas
 * proposer MontgoLFIer, ni « pen » un « sapeur-pompier ». Au-delà, le mot peut être n'importe où
 * (« lenchon », « retraite » dans « préretraite »).
 */
export const WORD_START_MAX_LENGTH = 3;

/**
 * Champs cherchables. L'expression doit rester identique, caractère pour caractère côté arbre
 * d'expression, à celle de l'index qui la sert, sans quoi PostgreSQL revient au balayage. Les
 * alias de table sont ceux des requêtes appelantes.
 */
export const SEARCH_FIELDS = {
  /** Colonne écrite par trigger (PR #1487), index `Politician_searchName_trgm_idx`. */
  politicianName: Prisma.sql`p."searchName"`,
  /** Index `Scrutin_title_search_trgm_idx`. */
  scrutinTitle: Prisma.sql`public.search_name_normalize(s."title")`,
  /** Index `LegislativeDossier_title_search_trgm_idx` : titre légal et titre court ensemble. */
  dossierTitle: Prisma.sql`public.search_name_normalize(d."title" || ' ' || COALESCE(d."shortTitle", ''))`,
  /** Index `FactCheck_title_search_trgm_idx`. */
  factCheckTitle: Prisma.sql`public.search_name_normalize(fc."title")`,
  /** Index `Commune_name_search_trgm_idx`. */
  communeName: Prisma.sql`public.search_name_normalize(c."name")`,
  /** 142 lignes : pas d'index, le calcul à la volée coûte moins qu'un index à maintenir. */
  partyName: Prisma.sql`public.search_name_normalize(p."name" || ' ' || COALESCE(p."shortName", ''))`,
  /** Une vingtaine de groupes : pas d'index. */
  groupName: Prisma.sql`public.search_name_normalize(g."name" || ' ' || COALESCE(g."code", '') || ' ' || COALESCE(g."shortName", ''))`,
  /**
   * Titre de l'affaire et nom de la personne concernée : « fillon » ou « emplois fictifs fillon »
   * trouvent l'affaire même si le titre ne nomme personne. Environ 600 affaires : pas d'index.
   * Suppose la jointure `JOIN "Politician" pol ON pol."id" = a."politicianId"`.
   */
  affairTitle: Prisma.sql`(public.search_name_normalize(a."title") || ' ' || COALESCE(pol."searchName", ''))`,
  /** Dossiers communs: small table, matched on the neutral procedure title. */
  affairCaseTitle: Prisma.sql`public.search_name_normalize(c."title")`,
  /** Texte publié d'une mesure, toujours filtré par candidature : pas d'index. */
  measureText: Prisma.sql`public.search_name_normalize(mr."text")`,
} as const;

export type SearchField = keyof typeof SEARCH_FIELDS;

/**
 * `name` pour un nom propre (tous les mots comptent), `text` pour un titre (mots outils et
 * lettres isolées retirés, un chiffre isolé gardé pour « 49 3 »).
 */
/** Un titre cherché dépasse rarement huit mots utiles ; un paragraphe collé reste borné. */
const MAX_TEXT_TOKENS = 8;

export type QueryKind = "name" | "text";

export type ParsedQuery = {
  normalized: string;
  tokens: string[];
};

export type MatchKind = "exact" | "approximate";

/** Forme normalisée et mots d'une saisie, ou `null` quand elle ne mérite aucune requête. */
export function parseSearchQuery(raw: string, kind: QueryKind): ParsedQuery | null {
  const normalized = normalizeNameQuery(raw);
  if (normalized.length < MIN_QUERY_LENGTH) return null;
  let tokens = nameQueryTokens(normalized);
  if (kind === "text") {
    // Filtrés avant le plafond : « réforme de la retraite à 64 ans » garde « ans ».
    const words = [...new Set(normalized.split(" "))];
    const meaningful = words.filter(
      (t) => (t.length >= 2 || /^[0-9]$/.test(t)) && !STOP_WORDS.has(t)
    );
    // « de la » ne contient que des mots outils : on les garde plutôt que de tout renvoyer.
    if (meaningful.length > 0) tokens = meaningful.slice(0, MAX_TEXT_TOKENS);
  }
  if (tokens.length === 0) return null;
  return { normalized, tokens };
}

/** Condition d'un mot. Les mots ne contiennent que [a-z0-9] : rien à échapper pour LIKE. */
function tokenCondition(field: Prisma.Sql, token: string): Prisma.Sql {
  if (token.length > WORD_START_MAX_LENGTH) return Prisma.sql`${field} LIKE ${`%${token}%`}`;
  // Deux LIKE sur l'expression indexée, plutôt que (' ' || champ) LIKE : l'index sert les deux.
  return Prisma.sql`(${field} LIKE ${`${token}%`} OR ${field} LIKE ${`% ${token}%`})`;
}

function wordStartCondition(field: Prisma.Sql, token: string): Prisma.Sql {
  return Prisma.sql`(${field} LIKE ${`${token}%`} OR ${field} LIKE ${`% ${token}%`})`;
}

/**
 * Passe lexicale : chaque mot apparaît dans le champ, dans n'importe quel ordre.
 * Rang, du plus fort au plus faible :
 * 3. le champ commence par toute la saisie (« jean luc mel », « marseille ») ;
 * 2. chaque mot commence un mot du champ (« melenchon jean », « retraites reforme ») ;
 * 1. chaque mot apparaît quelque part.
 * L'appelant départage à rang égal (notoriété, date, population).
 */
export function lexicalMatch(
  field: Prisma.Sql,
  query: ParsedQuery
): { where: Prisma.Sql; rank: Prisma.Sql } {
  const where = Prisma.join(
    query.tokens.map((t) => tokenCondition(field, t)),
    " AND "
  );
  const wordStarts = Prisma.join(
    query.tokens.map((t) => wordStartCondition(field, t)),
    " AND "
  );
  return {
    where: Prisma.sql`(${where})`,
    rank: Prisma.sql`CASE
      WHEN ${field} LIKE ${`${query.normalized}%`} THEN 3
      WHEN ${wordStarts} THEN 2
      ELSE 1
    END`,
  };
}

/**
 * Passe approchante : similarité trigramme stricte (opérateur `<<%`, seuil PostgreSQL 0,5) pour
 * les fautes de frappe (« melanchon », « marseile »). `score` va de 0 à 1.
 */
export function approximateMatch(
  field: Prisma.Sql,
  query: ParsedQuery
): { where: Prisma.Sql; score: Prisma.Sql } {
  return {
    where: Prisma.sql`${query.normalized} <<% ${field}`,
    score: Prisma.sql`strict_word_similarity(${query.normalized}, ${field})`,
  };
}

/**
 * Ce qu'une surface reçoit pour construire sa requête : un prédicat et un tri principal, à
 * compléter par ses propres filtres et départages.
 */
export type MatchClause = { where: Prisma.Sql; order: Prisma.Sql };

/**
 * Lance la passe lexicale, puis la passe approchante seulement si la première ne trouve rien.
 * Les deux ne se mélangent pas : ajouter « Blanchon » à une liste qui contient « Mélenchon »
 * ferait du bruit. `run` est la requête de la surface, appelée avec la clause à insérer.
 */
export async function searchWithFallback<T>(
  field: Prisma.Sql,
  query: ParsedQuery,
  run: (clause: MatchClause) => Promise<T[]>
): Promise<{ rows: T[]; matchKind: MatchKind }> {
  const lexical = lexicalMatch(field, query);
  const exact = await run({ where: lexical.where, order: Prisma.sql`${lexical.rank} DESC` });
  if (exact.length > 0) return { rows: exact, matchKind: "exact" };

  const approximate = approximateMatch(field, query);
  const rows = await run({
    where: approximate.where,
    order: Prisma.sql`${approximate.score} DESC`,
  });
  return { rows, matchKind: "approximate" };
}

/**
 * Plafond d'ids d'une recherche de listing. Les tables filtrées ainsi comptent quelques milliers
 * de lignes au plus : le plafond borne une saisie pathologique, il ne coupe rien d'utile.
 */
export const LISTING_ID_CAP = 5000;

/**
 * Ids correspondant à une saisie pour un listing qui garde son propre tri, ses filtres et son
 * décompte (`{ id: { in: ids } }`). `select` est la requête de la surface, sans tri ni limite,
 * qui reçoit le prédicat de correspondance. `null` quand la saisie ne mérite aucune requête :
 * l'appelant n'ajoute alors aucun filtre.
 */
export async function listingIdsMatching(
  field: Prisma.Sql,
  raw: string,
  kind: QueryKind,
  select: (where: Prisma.Sql) => Prisma.Sql
): Promise<string[] | null> {
  const parsed = parseSearchQuery(raw, kind);
  if (!parsed) return null;
  const { rows } = await searchWithFallback(field, parsed, ({ where }) =>
    db.$queryRaw<{ id: string }[]>(Prisma.sql`${select(where)} LIMIT ${LISTING_ID_CAP}`)
  );
  return rows.map((r) => r.id);
}
