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

/** Mots de liaison retirés autour d'un parti : « condamnés du RN », « élus RN condamnés ». */
const FILLER_WORDS = new Set(["du", "de", "des", "la", "le", "les", "au", "elus", "elu", "a"]);

export function detectSearchIntent(raw: string): SearchIntent | null {
  const normalized = normalizeNameQuery(raw);
  if (normalized.length < 2) return null;

  if (CANDIDATES.test(normalized)) return { kind: "candidates" };

  const programme = PROGRAMME.exec(normalized);
  if (programme) return { kind: "programme", name: programme[1]! };

  const words = normalized.split(" ");
  if (words.some((w) => CONVICTION_WORDS.has(w))) {
    const party = words.filter((w) => !CONVICTION_WORDS.has(w) && !FILLER_WORDS.has(w)).join(" ");
    if (party.length >= 2) return { kind: "convictions", party };
  }

  return null;
}

export type SearchShortcut = {
  label: string;
  href: string;
};
