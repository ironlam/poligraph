import type { SlappCriteriaPayload, QualificationRule } from "@/config/slapp";

/**
 * Why a case is refused. `external_missing`: no judge or named third party with a public source.
 * Poligraph never qualifies a procedure as a gag lawsuit on its own criteria.
 */
export type QualificationRefusal = "external_missing";

export type QualificationResult = {
  qualified: boolean;
  rule: QualificationRule | null;
  metCount: number;
  refusal: QualificationRefusal | null;
};

function isExternalQualificationDocumented(
  payload: SlappCriteriaPayload["externalQualification"]
): boolean {
  if (!payload.met) return false;
  if (!payload.source || payload.source.trim().length === 0) return false;
  if (!payload.qualifierName || payload.qualifierName.trim().length === 0) return false;
  return true;
}

/**
 * A case qualifies only when a judge or a named third party qualified it, with a public source.
 * The four other criteria document the case; they never qualify it on their own. `rule` records
 * whether the documentation also meets three criteria out of five.
 */
export function evaluateQualification(criteria: SlappCriteriaPayload): QualificationResult {
  const metCount = [
    criteria.asymmetry.met,
    criteria.publicInterest.met,
    criteria.disproportion.met,
    criteria.outcomeUnfavorable.met,
    criteria.externalQualification.met,
  ].filter(Boolean).length;

  if (!isExternalQualificationDocumented(criteria.externalQualification)) {
    return { qualified: false, rule: null, metCount, refusal: "external_missing" };
  }
  let rule: QualificationRule = "criterion5_only";
  if (metCount >= 3) rule = "3of5";
  return { qualified: true, rule, metCount, refusal: null };
}

export function isQualified(criteria: SlappCriteriaPayload): boolean {
  return evaluateQualification(criteria).qualified;
}
