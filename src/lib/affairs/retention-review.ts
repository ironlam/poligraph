import type { Prisma } from "@/generated/prisma";
import {
  AFFAIR_RETENTION_REVIEW,
  FAVORABLE_OUTCOME_STATUSES,
  OPEN_PROCEDURE_STATUSES,
  yearsAgo,
} from "@/config/affair-retention";
import { getPublishedAffairWhere } from "@/lib/affairs/public-filters";

/** Les motifs de revue de conservation, dans l'ordre de lecture du rapport. */
export type RetentionReviewReason =
  | "issueFavorableAncienne"
  | "condamnationDefinitiveAncienne"
  | "procedureOuverteSansMiseAJour"
  | "personneHorsVieePublique";

/**
 * Filtres de la revue de conservation (lecture seule). Chaque filtre ne porte que sur
 * des affaires publiées et désigne des fiches à réexaminer, jamais à masquer
 * automatiquement. Voir src/config/affair-retention.ts pour la justification.
 */
export function buildRetentionReviewWheres(
  now: Date = new Date()
): Record<RetentionReviewReason, Prisma.AffairWhereInput> {
  const r = AFFAIR_RETENTION_REVIEW;
  const published = getPublishedAffairWhere();

  // Date de l'issue : la date du jugement quand elle est connue, sinon la dernière
  // mise à jour de la fiche (borne prudente : elle ne peut que rajeunir la fiche).
  const decidedBefore = (cutoff: Date): Prisma.AffairWhereInput => ({
    OR: [{ verdictDate: { lt: cutoff } }, { verdictDate: null, updatedAt: { lt: cutoff } }],
  });

  return {
    issueFavorableAncienne: {
      ...published,
      status: { in: [...FAVORABLE_OUTCOME_STATUSES] },
      ...decidedBefore(yearsAgo(r.favorableOutcomeYears, now)),
    },
    condamnationDefinitiveAncienne: {
      ...published,
      status: "CONDAMNATION_DEFINITIVE",
      ...decidedBefore(yearsAgo(r.definitiveConvictionYears, now)),
    },
    procedureOuverteSansMiseAJour: {
      ...published,
      status: { in: [...OPEN_PROCEDURE_STATUSES] },
      updatedAt: { lt: yearsAgo(r.staleOpenProcedureYears, now) },
    },
    personneHorsVieePublique: {
      ...published,
      politician: {
        deathDate: null,
        mandates: {
          none: {
            OR: [{ isCurrent: true }, { endDate: { gte: yearsAgo(r.outOfPublicLifeYears, now) } }],
          },
        },
      },
    },
  };
}
