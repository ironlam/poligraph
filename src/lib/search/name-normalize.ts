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
export function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[œæß]/g, (ch) => LIGATURES[ch] ?? ch)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** `normalizeName` borné à la longueur d'une requête : ce qui part vers la base. */
export function normalizeNameQuery(raw: string): string {
  return normalizeName(raw.slice(0, MAX_QUERY_LENGTH));
}

/** Les mots distincts de la requête normalisée. Ils ne contiennent que [a-z0-9] : rien à échapper pour LIKE. */
export function nameQueryTokens(normalized: string): string[] {
  return [...new Set(normalized.split(" ").filter((t) => t.length > 0))].slice(0, MAX_TOKENS);
}

/**
 * Mots outils : ils figurent dans presque chaque titre, les garder ne ferait qu'élargir la
 * recherche (tous les scrutins pour « de ») sans préciser le sujet. Ils ne sont retirés que des
 * recherches de titres ; dans un nom propre, « le » de « le pen » compte.
 */
export const STOP_WORDS: ReadonlySet<string> = new Set([
  "au",
  "aux",
  "ce",
  "ces",
  "dans",
  "de",
  "des",
  "du",
  "en",
  "et",
  "la",
  "le",
  "les",
  "leur",
  "par",
  "pour",
  "sa",
  "se",
  "ses",
  "son",
  "sur",
  "un",
  "une",
]);
