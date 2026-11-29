/**
 * Pure name normalization, shared by the person search and the search log. No database import,
 * so a validation schema or a client component can use it.
 */

/** Un nom de personne dépasse rarement cinq mots ; un paragraphe collé ne construit pas une requête géante. */
const MAX_TOKENS = 6;
const MAX_QUERY_LENGTH = 120;

const LIGATURES: Record<string, string> = { œ: "oe", æ: "ae", ß: "ss" };

/**
 * Miroir TypeScript de `public.search_name_normalize` : minuscules, sans accents, tout ce qui
 * n'est ni lettre ni chiffre devient une espace. « Jean-Luc Mélenchon » donne
 * « jean luc melenchon », exactement comme la colonne indexée.
 */
export function normalizeNameQuery(raw: string): string {
  return raw
    .slice(0, MAX_QUERY_LENGTH)
    .toLowerCase()
    .replace(/[œæß]/g, (ch) => LIGATURES[ch] ?? ch)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Les mots distincts de la requête normalisée. Ils ne contiennent que [a-z0-9] : rien à échapper pour LIKE. */
export function nameQueryTokens(normalized: string): string[] {
  return [...new Set(normalized.split(" ").filter((t) => t.length > 0))].slice(0, MAX_TOKENS);
}
