import type { MeasureBudgetEffectNature, MeasureBudgetEffectPeriod } from "@/generated/prisma";

/**
 * The closed vocabulary of the « effet budgétaire déclaré » label, in the order every surface
 * lists it. Here, with no dependency, so a public page can read the order without importing the
 * module that writes the labels.
 */
export const BUDGET_EFFECT_NATURES = [
  "DEPENSE_NOUVELLE",
  "ECONOMIE",
  "RECETTE_NOUVELLE",
  "BAISSE_DE_RECETTE",
  "MONTANT_DE_REFERENCE",
] as const satisfies readonly MeasureBudgetEffectNature[];

export const BUDGET_EFFECT_PERIODS = [
  "PAR_AN",
  "CUMULE",
  "NON_PRECISEE",
] as const satisfies readonly MeasureBudgetEffectPeriod[];
