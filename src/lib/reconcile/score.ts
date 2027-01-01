import { normalizeName } from "@/lib/search/name-normalize";

/**
 * Notation d'un rapprochement de nom, sans accès à la base : la route `/api/reconcile` lui
 * fournit les fiches trouvées par la recherche de personnes, elle rend un score et une décision.
 *
 * Deux règles tiennent la décision `match` :
 * 1. le nom se compare par ensemble de mots normalisés, donc « FAURE Olivier », « Olivier Faure »
 *    et « olivier faure » désignent le même nom ;
 * 2. une fiche n'est retenue que si elle devance strictement toutes les autres. Deux homonymes
 *    que rien ne départage restent tous deux à trancher par la personne.
 */

/** Un jour : une date de naissance saisie peut glisser d'un jour selon le fuseau de la source. */
const BIRTH_DATE_TOLERANCE_MS = 86_400_000;

/** Un nom exact laisse la place des deux bonus sous le plafond de 100 : chacun départage. */
const NAME_SCORE = { exact: 85, partial: 60, approximate: 40 } as const;
const BIRTH_DATE_BONUS = 10;
const BIRTH_DATE_PENALTY = 50;
const DEPARTMENT_BONUS = 5;

export type NameKind = keyof typeof NAME_SCORE;

export interface ReconcileCandidate {
  fullName: string;
  birthDate: Date | null;
  departmentCodes: readonly string[];
}

export interface ReconcileHints {
  birthDate?: Date | null;
  department?: string | null;
}

export interface CandidateScore {
  score: number;
  nameKind: NameKind;
  birthDateMatches: boolean;
  birthDateConflicts: boolean;
}

/**
 * Tous les mots distincts d'un nom, normalisés comme la colonne de recherche. Les plafonds de la
 * recherche (longueur, nombre de mots) ne s'appliquent pas ici : un mot ignoré ferait passer un
 * nom plus long pour le même nom.
 */
export function nameTokens(raw: string): string[] {
  return [
    ...new Set(
      normalizeName(raw)
        .split(" ")
        .filter((token) => token.length > 0)
    ),
  ];
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Une date de naissance lue dans une propriété de requête : un jour ISO (`1968-08-18`) qui
 * existe au calendrier, sinon `null`. Une année seule ou un 30 février ne confirment rien.
 */
export function parseBirthDate(raw: string | undefined): Date | null {
  const value = raw?.trim();
  if (!value || !ISO_DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  if (date.toISOString().slice(0, 10) !== value) return null;
  return date;
}

/** Les bornes d'une recherche par date de naissance, avec la même tolérance que la notation. */
export function birthDateWindow(birthDate: Date): { gte: Date; lte: Date } {
  return {
    gte: new Date(birthDate.getTime() - BIRTH_DATE_TOLERANCE_MS),
    lte: new Date(birthDate.getTime() + BIRTH_DATE_TOLERANCE_MS),
  };
}

function isSubset(subset: readonly string[], of: ReadonlySet<string>): boolean {
  return subset.every((token) => of.has(token));
}

function compareNames(
  queryTokens: readonly string[],
  candidateTokens: readonly string[]
): NameKind {
  const query = new Set(queryTokens);
  const candidate = new Set(candidateTokens);
  const queryInCandidate = isSubset(queryTokens, candidate);
  const candidateInQuery = isSubset(candidateTokens, query);

  if (queryInCandidate && candidateInQuery) return "exact";
  if (queryInCandidate || candidateInQuery) return "partial";
  return "approximate";
}

export function scoreCandidate(
  queryTokens: readonly string[],
  candidate: ReconcileCandidate,
  hints: ReconcileHints
): CandidateScore {
  const nameKind = compareNames(queryTokens, nameTokens(candidate.fullName));
  let score: number = NAME_SCORE[nameKind];
  let birthDateMatches = false;
  let birthDateConflicts = false;

  if (hints.birthDate && candidate.birthDate) {
    const gap = Math.abs(candidate.birthDate.getTime() - hints.birthDate.getTime());
    birthDateMatches = gap <= BIRTH_DATE_TOLERANCE_MS;
    birthDateConflicts = !birthDateMatches;
  }
  if (birthDateMatches) score += BIRTH_DATE_BONUS;
  if (birthDateConflicts) score -= BIRTH_DATE_PENALTY;

  // Un département différent ne retire rien : un élu change de territoire, et tous les mandats
  // ne portent pas leur département.
  if (hints.department && candidate.departmentCodes.includes(hints.department)) {
    score += DEPARTMENT_BONUS;
  }

  return {
    score: Math.min(100, Math.max(0, score)),
    nameKind,
    birthDateMatches,
    birthDateConflicts,
  };
}

/**
 * L'indice de la fiche à retenir d'office, ou `null` quand la personne doit trancher.
 *
 * Retenue si elle devance strictement toutes les autres, sans date de naissance contraire, et
 * si son nom est exact, ou partiel mais confirmé par la date de naissance (« Faure » né le même
 * jour, un deuxième prénom en trop dans le fichier).
 */
export function pickMatchIndex(scores: readonly CandidateScore[]): number | null {
  let bestIndex: number | null = null;
  let bestScore = -1;
  let tied = false;

  scores.forEach((entry, index) => {
    if (entry.score > bestScore) {
      bestIndex = index;
      bestScore = entry.score;
      tied = false;
    } else if (entry.score === bestScore) {
      tied = true;
    }
  });

  if (bestIndex === null || tied) return null;

  const best = scores[bestIndex]!;
  if (best.birthDateConflicts) return null;
  if (best.nameKind === "exact") return bestIndex;
  if (best.nameKind === "partial" && best.birthDateMatches) return bestIndex;
  return null;
}
