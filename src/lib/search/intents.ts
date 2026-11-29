import { normalizeNameQuery } from "./name-normalize";

/**
 * Intentions reconnues dans une requête, pour proposer un raccourci au-dessus des résultats.
 * La détection est textuelle et sans base : la route résout ensuite le nom ou le parti, et ne
 * montre un raccourci que si la cible existe.
 *
 * - « candidats », « candidats 2027 », « présidentielle » : la liste des candidats ;
 * - « programme bardella », « mesures de mélenchon » : la fiche candidat de la personne ;
 * - « condamnés RN », « condamnations LR » : le listing des élus du parti, filtré sur les
 *   condamnations définitives (probité ou financement politique).
 */
export type SearchIntent =
  | { kind: "candidates" }
  | { kind: "programme"; name: string }
  | { kind: "convictions"; party: string };

const CANDIDATES =
  /^(?:(?:les )?candidat(?:e|s|es)?(?: (?:a |de )?(?:la )?presidentielles?)?|(?:la )?presidentielles?)(?: 2027)?$/;

const PROGRAMME = /^(?:programmes?|projets?|mesures|propositions) (?:(?:de|du|d) )?(.{2,})$/;

const CONVICTION_WORDS = new Set([
  "condamne",
  "condamnes",
  "condamnee",
  "condamnees",
  "condamnation",
  "condamnations",
]);

/**
 * Mots de liaison retirés en bordure du parti : « condamnés du RN », « élus LR condamnés ».
 * Jamais à l'intérieur ni les articles (« la », « les ») : ils appartiennent à des noms de
 * partis (« La République en marche », « Les Républicains », « Debout la France »).
 */
const EDGE_FILLERS = new Set([
  "du",
  "de",
  "des",
  "d",
  "au",
  "aux",
  "a",
  "chez",
  "parmi",
  "elus",
  "elu",
]);

function trimFillers(words: string[]): string[] {
  let start = 0;
  let end = words.length;
  while (start < end && EDGE_FILLERS.has(words[start]!)) start += 1;
  while (end > start && EDGE_FILLERS.has(words[end - 1]!)) end -= 1;
  return words.slice(start, end);
}

/** Le parti est le segment qui suit le mot de condamnation, ou à défaut celui qui le précède. */
function partyAroundConviction(words: string[]): string {
  const index = words.findIndex((w) => CONVICTION_WORDS.has(w));
  const after = trimFillers(words.slice(index + 1).filter((w) => !CONVICTION_WORDS.has(w)));
  if (after.length > 0) return after.join(" ");
  return trimFillers(words.slice(0, index)).join(" ");
}

export function detectSearchIntent(raw: string): SearchIntent | null {
  const normalized = normalizeNameQuery(raw);
  if (normalized.length < 2) return null;

  if (CANDIDATES.test(normalized)) return { kind: "candidates" };

  const programme = PROGRAMME.exec(normalized);
  if (programme) return { kind: "programme", name: programme[1]! };

  const words = normalized.split(" ");
  if (words.some((w) => CONVICTION_WORDS.has(w))) {
    const party = partyAroundConviction(words);
    if (party.length >= 2) return { kind: "convictions", party };
  }

  return null;
}

export type SearchShortcut = {
  label: string;
  href: string;
};
