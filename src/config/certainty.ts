import type { AffairStatus, Involvement, JurisdictionOrder } from "@/generated/prisma";

/**
 * Involvements qui désignent la personne suivie comme mise en cause. Défini ici (module sans
 * dépendance d'exécution, importé par des composants client) et réexporté par
 * `@/lib/affairs/public-filters`, qui reste la porte d'entrée des prédicats.
 * INDIRECT (« Témoin/Secondaire ») n'en fait pas partie.
 */
export const ADVERSE_INVOLVEMENTS = ["DIRECT"] as const;

/**
 * Seul ordre de juridiction compté dans les agrégats à charge. Même raison d'être ici
 * qu'ADVERSE_INVOLVEMENTS : un composant client peut l'importer sans tirer Prisma.
 */
export const ADVERSE_JURISDICTION_ORDER = "PENAL" as const;

export type CertaintyLevel =
  | "ETABLI"
  | "PRONONCE"
  | "EN_COURS"
  | "CLOS_SANS_CHARGE"
  | "CLOS_FAVORABLE";

/**
 * Whether a certainty/status badge describes the tracked politician themselves.
 *
 * An affair's `status` (and the certainty derived from it) describes the outcome
 * for the person prosecuted. Only DIRECT makes the tracked politician that person;
 * for INDIRECT (witness, secondary role), PLAINTIFF, VICTIM or MENTIONED_ONLY the
 * status refers to a third party, so a charging certainty badge ("Condamnation
 * définitive") would misrepresent them (issue #383). Mirrors the guard in
 * `AffairStatusNotice`.
 */
export function isAccusedInvolvement(involvement: Involvement): boolean {
  return (ADVERSE_INVOLVEMENTS as readonly Involvement[]).includes(involvement);
}

/** Le statut du dossier n'est un statut personnel que pour la personne mise en cause. */
export function getAttributedAffairStatus(affair: {
  status: AffairStatus;
  involvement: Involvement;
}): AffairStatus | null {
  return isAccusedInvolvement(affair.involvement) ? affair.status : null;
}

const STATUS_TO_CERTAINTY: Record<AffairStatus, CertaintyLevel> = {
  CONDAMNATION_DEFINITIVE: "ETABLI",
  CONDAMNATION_PREMIERE_INSTANCE: "PRONONCE",
  APPEL_EN_COURS: "PRONONCE",
  CONDAMNATION_EN_APPEL: "PRONONCE",
  POURVOI_EN_CASSATION: "PRONONCE",
  PLAINTE_DEPOSEE: "EN_COURS",
  SIGNALEMENT_PARQUET: "EN_COURS",
  ENQUETE_PRELIMINAIRE: "EN_COURS",
  INSTRUCTION: "EN_COURS",
  INSTRUCTION_CLOTUREE_SANS_MISE_EN_EXAMEN: "CLOS_SANS_CHARGE",
  MISE_EN_EXAMEN: "EN_COURS",
  RENVOI_TRIBUNAL: "EN_COURS",
  PROCES_EN_COURS: "EN_COURS",
  RELAXE: "CLOS_FAVORABLE",
  ACQUITTEMENT: "CLOS_FAVORABLE",
  NON_LIEU: "CLOS_FAVORABLE",
  PRESCRIPTION: "CLOS_FAVORABLE",
  CLASSEMENT_SANS_SUITE: "CLOS_FAVORABLE",
};

export function getCertaintyLevel(status: AffairStatus): CertaintyLevel {
  return STATUS_TO_CERTAINTY[status];
}

/** Certitude d'une affaire pour la personne suivie, null quand elle n'est pas la personne mise en cause. */
/**
 * Niveau de certitude à charge, ou null. L'échelle est pénale (« condamnation définitive »,
 * « procédure en cours ») : hors du pénal, elle affirmerait une condamnation qui n'existe pas.
 * Un ordre absent vaut pénal. Un appelant qui doit savoir si la personne est mise en cause
 * lit `isAccusedInvolvement`, pas ce niveau.
 */
export function getAttributedCertaintyLevel(affair: {
  involvement: Involvement;
  status: AffairStatus;
  jurisdictionOrder?: JurisdictionOrder;
}): CertaintyLevel | null {
  if (affair.jurisdictionOrder && affair.jurisdictionOrder !== ADVERSE_JURISDICTION_ORDER) {
    return null;
  }
  return isAccusedInvolvement(affair.involvement) ? getCertaintyLevel(affair.status) : null;
}

const INACTIVE_LEVELS: ReadonlySet<CertaintyLevel> = new Set([
  "CLOS_SANS_CHARGE",
  "CLOS_FAVORABLE",
]);

export function isActiveCertainty(level: CertaintyLevel): boolean {
  return !INACTIVE_LEVELS.has(level);
}

export const CERTAINTY_LABELS: Record<CertaintyLevel, string> = {
  ETABLI: "Condamnation définitive",
  PRONONCE: "Condamnation non définitive",
  EN_COURS: "Procédure en cours",
  CLOS_SANS_CHARGE: "Instruction clôturée, sans mise en examen",
  CLOS_FAVORABLE: "Procédure close sans condamnation",
};

export const CERTAINTY_COLORS: Record<CertaintyLevel, string> = {
  ETABLI: "text-red-700 bg-red-100 dark:text-red-300 dark:bg-red-900/40",
  PRONONCE: "text-orange-700 bg-orange-100 dark:text-orange-300 dark:bg-orange-900/40",
  EN_COURS: "text-amber-700 bg-amber-100 dark:text-amber-300 dark:bg-amber-900/40",
  CLOS_SANS_CHARGE: "text-slate-700 bg-slate-100 dark:text-slate-300 dark:bg-slate-800/60",
  CLOS_FAVORABLE: "text-gray-600 bg-gray-100 dark:text-gray-400 dark:bg-gray-800",
};

export const CERTAINTY_SORT_ORDER: Record<CertaintyLevel, number> = {
  ETABLI: 0,
  PRONONCE: 1,
  EN_COURS: 2,
  CLOS_SANS_CHARGE: 3,
  CLOS_FAVORABLE: 4,
};

export const CERTAINTY_DESCRIPTIONS: Record<CertaintyLevel, string> = {
  ETABLI: "Culpabilité établie par décision définitive, voies de recours épuisées.",
  PRONONCE:
    "Condamnation prononcée en première instance ou en appel, sans caractère définitif établi. La présomption d'innocence s'applique.",
  EN_COURS:
    "Procédure judiciaire active. Aucun jugement n'a été rendu. La présomption d'innocence s'applique.",
  CLOS_SANS_CHARGE:
    "L'instruction est terminée sans qu'aucune mise en examen ait été prononcée. Le règlement du dossier, non-lieu ou renvoi, reste à venir. Aucune condamnation n'a été prononcée et la présomption d'innocence s'applique.",
  CLOS_FAVORABLE:
    "Procédure terminée sans condamnation (relaxe, acquittement, non-lieu, prescription ou classement sans suite).",
};

export const CERTAINTY_SCORE: Record<CertaintyLevel, number> = {
  ETABLI: 4,
  PRONONCE: 3,
  EN_COURS: 2,
  CLOS_SANS_CHARGE: 1,
  CLOS_FAVORABLE: 0,
};

/** Get all AffairStatus values for a given certainty level */
export function getStatusesForCertainty(level: CertaintyLevel): AffairStatus[] {
  return Object.entries(STATUS_TO_CERTAINTY)
    .filter(([, l]) => l === level)
    .map(([status]) => status as AffairStatus);
}

/** All AffairStatus values that are NOT clos favorable (for DB where clauses) */
export const ACTIVE_AFFAIR_STATUSES: AffairStatus[] = Object.entries(STATUS_TO_CERTAINTY)
  .filter(([, level]) => isActiveCertainty(level))
  .map(([status]) => status as AffairStatus);
