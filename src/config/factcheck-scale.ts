import { VERDICT_GROUPS } from "@/config/labels";
import type { FactCheckRating } from "@/types";

/**
 * The five-step verdict scale shared by the list filter, the card rule and the fact-check page.
 * The pill always shows the outlet's exact rating (FACTCHECK_RATING_LABELS); the scale only gives
 * its position. UNVERIFIABLE sits outside the scale.
 */
export type ScaleStep = 1 | 2 | 3 | 4 | 5;

export interface ScaleStepInfo {
  step: ScaleStep;
  label: string;
  /** Value of the `verdict` query parameter that selects this step on /factchecks. */
  filterValue: string;
  ratings: FactCheckRating[];
}

export const VERDICT_SCALE: ScaleStepInfo[] = [
  { step: 1, label: "Faux", filterValue: "FALSE", ratings: ["FALSE"] },
  { step: 2, label: "Plutôt faux", filterValue: "MOSTLY_FALSE", ratings: ["MOSTLY_FALSE"] },
  { step: 3, label: "Mitigé", filterValue: "trompeur", ratings: [...VERDICT_GROUPS.trompeur] },
  { step: 4, label: "Plutôt vrai", filterValue: "MOSTLY_TRUE", ratings: ["MOSTLY_TRUE"] },
  { step: 5, label: "Vrai", filterValue: "TRUE", ratings: ["TRUE"] },
];

export const SCALE_OUTSIDE = {
  label: "Invérifiable",
  filterValue: "UNVERIFIABLE",
  ratings: ["UNVERIFIABLE"] as FactCheckRating[],
};

export function scaleStepOf(rating: FactCheckRating): ScaleStep | null {
  return VERDICT_SCALE.find((s) => s.ratings.includes(rating))?.step ?? null;
}

/** Step selected by a `verdict` query value, or null for any other value. */
export function scaleStepOfFilter(verdict: string | undefined): ScaleStep | null {
  return VERDICT_SCALE.find((s) => s.filterValue === verdict)?.step ?? null;
}

/** CSS colour of a step, as a token: `--scale-N`, or `--scale-hors` outside the scale. */
export function scaleColor(step: ScaleStep | null): string {
  return step ? `var(--scale-${step})` : "var(--scale-hors)";
}

export function scaleInk(step: ScaleStep | null): string {
  return step ? `var(--scale-${step}-ink)` : "var(--scale-hors-ink)";
}

const ORDINALS = ["première", "deuxième", "troisième", "quatrième", "cinquième"];

/** Accessible name of a scale rule, e.g. "Sur l'échelle des verdicts, deuxième cran sur cinq : plutôt faux". */
export function scaleRuleLabel(rating: FactCheckRating): string {
  const step = scaleStepOf(rating);
  if (!step) return "Hors de l'échelle des verdicts : invérifiable";
  const info = VERDICT_SCALE[step - 1]!;
  return `Sur l'échelle des verdicts, ${ORDINALS[step - 1]} position sur cinq, de faux à vrai : ${info.label.toLowerCase()}`;
}
