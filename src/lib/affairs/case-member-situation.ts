import { INVOLVEMENT_LABELS, getAffairStatusLabel } from "@/config/labels";
import { isAccusedInvolvement } from "@/config/certainty";
import { formatDate } from "@/lib/utils";
import type { AffairStatus, Involvement, JurisdictionOrder } from "@/generated/prisma";

/**
 * Statuses where no court has ruled on the person yet. A person who died at one of these stages
 * was never tried: showing "Renvoi devant le tribunal" next to convictions would announce a trial
 * that will not happen (death ends the prosecution, article 6 of the code de procédure pénale).
 */
const BEFORE_JUDGMENT: ReadonlySet<AffairStatus> = new Set<AffairStatus>([
  "PLAINTE_DEPOSEE",
  "SIGNALEMENT_PARQUET",
  "ENQUETE_PRELIMINAIRE",
  "INSTRUCTION",
  "INSTRUCTION_CLOTUREE_SANS_MISE_EN_EXAMEN",
  "MISE_EN_EXAMEN",
  "RENVOI_TRIBUNAL",
  "PROCES_EN_COURS",
]);

export interface CaseMemberSituationInput {
  status: AffairStatus;
  involvement: Involvement;
  jurisdictionOrder: JurisdictionOrder;
  politician: { civility: string | null; deathDate: Date | null };
}

/**
 * What a dossier commun page says next to a name. Each person's own situation, never the case's.
 * Plain text: the page draws every situation in the same neutral style, so that no colour ranks
 * people by gravity next to each other.
 * - not accused (victim, plaintiff, witness): the involvement, a status would read as theirs;
 * - accused and dead before any judgment: that fact, in place of a pending stage;
 * - otherwise the exact public label of the fiche's status.
 */
export function getCaseMemberSituation(member: CaseMemberSituationInput): string {
  if (!isAccusedInvolvement(member.involvement)) {
    return INVOLVEMENT_LABELS[member.involvement];
  }
  const { deathDate, civility } = member.politician;
  if (deathDate && BEFORE_JUDGMENT.has(member.status)) {
    const feminine = civility === "Mme";
    return `${feminine ? "Morte" : "Mort"} le ${formatDate(deathDate)} sans avoir été ${feminine ? "jugée" : "jugé"}`;
  }
  return getAffairStatusLabel(member.status, member.jurisdictionOrder);
}
