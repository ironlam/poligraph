"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import {
  MAX_BUDGET_EFFECT_AMOUNT_EUROS,
  approveSuggestedBudgetEffects,
  MAX_BUDGET_EFFECT_BATCH,
  proposeMeasureBudgetEffect,
  removeMeasureBudgetEffect,
  reviewMeasureBudgetEffect,
} from "@/lib/measures/budget-effects";
import { MeasureValidationError } from "@/lib/measures/errors";
import {
  BUDGET_EFFECT_NATURES,
  BUDGET_EFFECT_PERIODS,
} from "@/lib/presidentielle/budget-effect-natures";
import {
  ACTOR,
  getAuditRequestMetadata,
  invalid,
  revisionTargetSchema,
  toFailure,
  type ActionResult,
} from "./shared";

const budgetEffectReviewInputSchema = revisionTargetSchema
  .extend({
    nature: z.enum(BUDGET_EFFECT_NATURES),
    amountEuros: z.number().int().positive().max(MAX_BUDGET_EFFECT_AMOUNT_EUROS).nullable(),
    period: z.enum(BUDGET_EFFECT_PERIODS),
  })
  .strict();

const budgetEffectBatchInputSchema = z
  .object({
    suggestions: z
      .array(z.object({ revisionId: z.string().min(1), proposedAt: z.iso.datetime() }).strict())
      .min(1)
      .max(MAX_BUDGET_EFFECT_BATCH),
  })
  .strict();

export type BudgetEffectBatchActionResult =
  | { ok: true; approved: number; skipped: number }
  | { ok: false; message: string };

function revalidateBudgetEffects(measureId: string): void {
  revalidatePath("/admin/mesures/effets-budgetaires");
  revalidatePath(`/admin/mesures/${measureId}`);
}

export const proposeBudgetEffectAction = adminAction(
  revisionTargetSchema,
  async (input): Promise<ActionResult> => {
    try {
      const result = await proposeMeasureBudgetEffect(input.revisionId, { proposedBy: ACTOR });
      if (result.outcome === "NO_ANSWER") {
        return { ok: false, message: "L’analyse automatique n’a rien proposé pour cette mesure." };
      }
      revalidateBudgetEffects(input.measureId);
      return { ok: true };
    } catch (error) {
      if (error instanceof MeasureValidationError) return toFailure(error);
      return { ok: false, message: "L’analyse automatique a échoué. Réessayez plus tard." };
    }
  },
  invalid("Révision à analyser invalide")
);

export const reviewBudgetEffectAction = adminAction(
  budgetEffectReviewInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      const requestMetadata = await getAuditRequestMetadata();
      await reviewMeasureBudgetEffect({
        revisionId: input.revisionId,
        nature: input.nature,
        amountEuros: input.amountEuros,
        period: input.period,
        reviewedBy: ACTOR,
        ...requestMetadata,
      });
      revalidateBudgetEffects(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Étiquette budgétaire invalide")
);

/** Validates suggestions as they stand. The values come from the database, never from the form. */
export const approveBudgetEffectBatchAction = adminAction(
  budgetEffectBatchInputSchema,
  async (input): Promise<BudgetEffectBatchActionResult> => {
    try {
      const requestMetadata = await getAuditRequestMetadata();
      const result = await approveSuggestedBudgetEffects({
        suggestions: input.suggestions,
        reviewedBy: ACTOR,
        ...requestMetadata,
      });
      revalidatePath("/admin/mesures/effets-budgetaires");
      return { ok: true, ...result };
    } catch (error) {
      const failure = toFailure(error);
      return {
        ok: false,
        message: failure.ok ? "La validation du lot a échoué." : failure.message,
      };
    }
  },
  {
    onInvalid: (): BudgetEffectBatchActionResult => ({
      ok: false,
      message: `Un lot contient entre 1 et ${MAX_BUDGET_EFFECT_BATCH} étiquettes`,
    }),
  }
);

export const removeBudgetEffectAction = adminAction(
  revisionTargetSchema,
  async (input): Promise<ActionResult> => {
    try {
      const requestMetadata = await getAuditRequestMetadata();
      await removeMeasureBudgetEffect({
        revisionId: input.revisionId,
        reviewedBy: ACTOR,
        ...requestMetadata,
      });
      revalidateBudgetEffects(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Étiquette budgétaire invalide")
);
