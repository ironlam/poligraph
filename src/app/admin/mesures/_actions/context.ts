"use server";

import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import {
  generateMeasureContextDraft,
  type ContextGenerationSkipReason,
} from "@/lib/measures/context-generation";
import { MeasureConcurrencyError, MeasureValidationError } from "@/lib/measures/errors";
import {
  ACTOR,
  getAuditRequestMetadata,
  invalid,
  parseDate,
  revalidate,
  toFailure,
  type ActionResult,
} from "./shared";

const contextGenerationInputSchema = z
  .object({ measureId: z.string().min(1), expectedUpdatedAt: z.string().min(1).optional() })
  .strict();

const contextGenerationBatchInputSchema = z
  .object({ measureIds: z.array(z.string().min(1)).min(1).max(10) })
  .strict();

export type ContextGenerationBatchActionResult = {
  ok: true;
  created: number;
  skipped: number;
  failed: number;
};

function contextSkipMessage(reason: ContextGenerationSkipReason): string {
  switch (reason) {
    case "ACTIVE_DRAFT":
      return "Un brouillon est déjà en cours : il n'a pas été remplacé.";
    case "ALREADY_HAS_DETAILS":
      return "Cette mesure possède déjà un contexte documenté.";
    case "NO_PUBLISHED_REVISION":
      return "La mesure doit être publiée avant de proposer un contexte.";
    case "NO_VALID_EVIDENCE":
      return "Cette mesure ne possède pas de preuve V6 valide.";
    case "NO_SUPPORTING_CONTEXT":
      return "La preuve ne contient pas de contexte distinct de la formulation.";
    case "PREVIOUS_CONTEXT_ATTEMPT":
      return "Une génération a déjà conclu que cette révision ne pouvait pas produire de contexte exploitable.";
    case "NO_USEFUL_CONTEXT":
      return "Mistral n'a trouvé aucun contexte utile distinct de la formulation.";
    case "NOT_REGENERATABLE_CONTEXT":
      return "Ce contexte ne correspond pas à une ancienne génération remplaçable.";
  }
}

export const generateContextDraftAction = adminAction(
  contextGenerationInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      const requestMetadata = await getAuditRequestMetadata();
      const result = await generateMeasureContextDraft(input.measureId, {
        expectedUpdatedAt: input.expectedUpdatedAt
          ? parseDate(input.expectedUpdatedAt, "La version attendue")
          : undefined,
        generatedBy: ACTOR,
        ...requestMetadata,
      });
      if (result.status === "SKIPPED") {
        return { ok: false, message: contextSkipMessage(result.reason) };
      }
      revalidate(input.measureId);
      return { ok: true, measureId: input.measureId };
    } catch (error) {
      if (error instanceof MeasureConcurrencyError || error instanceof MeasureValidationError) {
        return toFailure(error);
      }
      return {
        ok: false,
        message: "La génération du contexte a échoué. Réessayez plus tard.",
      };
    }
  },
  invalid("Mesure à enrichir invalide")
);

export const generateContextDraftBatchAction = adminAction(
  contextGenerationBatchInputSchema,
  async (input): Promise<ContextGenerationBatchActionResult> => {
    const measureIds = [...new Set(input.measureIds)];
    const requestMetadata = await getAuditRequestMetadata();
    let created = 0;
    let skipped = 0;
    let failed = 0;
    for (const measureId of measureIds) {
      try {
        const result = await generateMeasureContextDraft(measureId, {
          generatedBy: ACTOR,
          ...requestMetadata,
        });
        if (result.status === "CREATED") {
          created += 1;
          revalidate(measureId);
        } else {
          skipped += 1;
        }
      } catch {
        failed += 1;
      }
    }
    return { ok: true, created, skipped, failed };
  },
  {
    // This result has no failure shape: the screen only knows counts, so a malformed lot throws.
    onInvalid: () => {
      throw new MeasureValidationError("Le lot doit contenir de 1 à 10 mesures");
    },
  }
);
