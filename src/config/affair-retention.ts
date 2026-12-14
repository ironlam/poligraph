import type { AffairStatus } from "@/generated/prisma";
import { getStatusesForCertainty } from "@/config/certainty";

/**
 * Revue de conservation des affaires publiées (RGPD art. 5.1 d et e, art. 10).
 *
 * Ces seuils ne suppriment rien et ne masquent rien : ils désignent les fiches dont la
 * nécessité doit être réexaminée par un humain. La jurisprudence exige un examen
 * régulier de la nécessité de conserver des données pénales (CJUE, 30 janvier 2024,
 * C-118/22) et pèse le temps écoulé, la notoriété et le rôle public de la personne
 * (CE, 6 décembre 2019, n° 401258 ; CEDH, GC, 4 juillet 2023, Hurbain c. Belgique).
 *
 * Les valeurs sont des choix éditoriaux prudents, pas des délais légaux. Elles sont
 * lues par scripts/audit-affairs-compliance.ts.
 */
export const AFFAIR_RETENTION_REVIEW = {
  /**
   * Issue favorable (relaxe, acquittement, non-lieu, classement, prescription) plus
   * ancienne que ce délai : l'intérêt d'informer décroît, l'atteinte demeure.
   */
  favorableOutcomeYears: 2,
  /**
   * Condamnation définitive plus ancienne que ce délai. Ordre de grandeur de la
   * réhabilitation de plein droit pour une peine unique de prison de plus d'un an
   * (art. 133-13 du code pénal), qui interdit à certaines personnes d'en rappeler
   * l'existence (art. 133-11 et 133-16).
   */
  definitiveConvictionYears: 10,
  /**
   * Procédure non close sans aucune mise à jour depuis ce délai : le statut affiché
   * risque de ne plus refléter la situation actuelle (exactitude, art. 5.1 d).
   */
  staleOpenProcedureYears: 2,
  /**
   * Personne sans mandat en cours ni mandat terminé depuis ce délai : la notoriété et
   * le rôle public, qui justifient la publication, sont à réévaluer.
   */
  outOfPublicLifeYears: 10,
} as const;

/** Issues favorables : source unique, le niveau CLOS_FAVORABLE de config/certainty. */
export const FAVORABLE_OUTCOME_STATUSES: readonly AffairStatus[] =
  getStatusesForCertainty("CLOS_FAVORABLE");

/** Procédures non closes pour la personne : en cours ou condamnation non définitive. */
export const OPEN_PROCEDURE_STATUSES: readonly AffairStatus[] = [
  ...getStatusesForCertainty("EN_COURS"),
  ...getStatusesForCertainty("PRONONCE"),
];

/** Date limite : maintenant moins `years` années. */
export function yearsAgo(years: number, now: Date = new Date()): Date {
  const d = new Date(now);
  d.setFullYear(d.getFullYear() - years);
  return d;
}
