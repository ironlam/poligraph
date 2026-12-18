"use server";

import { adminAction } from "@/lib/admin/action";
import { MeasureValidationError } from "@/lib/measures/errors";
import {
  addMeasureRevisionSubtopic,
  proposeMeasureRevisionSubtopics,
  reviewMeasureRevisionSubtopic,
} from "@/lib/measures/subtopics";
import { z } from "zod";
import {
  ACTOR,
  invalid,
  revalidate,
  revisionTargetSchema,
  toFailure,
  type ActionResult,
} from "./shared";

const subtopicReviewInputSchema = revisionTargetSchema
  .extend({
    subtopicId: z.string().min(1),
    status: z.enum(["APPROVED", "REJECTED"]),
  })
  .strict();

const subtopicAddInputSchema = revisionTargetSchema
  .extend({ subtopicId: z.string().min(1) })
  .strict();

export const proposeSubtopicsAction = adminAction(
  revisionTargetSchema,
  async (input): Promise<ActionResult> => {
    try {
      await proposeMeasureRevisionSubtopics(input.revisionId, {
        proposedBy: ACTOR,
        allowWhenApproved: true,
      });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      if (error instanceof MeasureValidationError) return toFailure(error);
      return { ok: false, message: "La proposition automatique a échoué. Réessayez plus tard." };
    }
  },
  invalid("Révision à classer invalide")
);

export const reviewSubtopicAction = adminAction(
  subtopicReviewInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await reviewMeasureRevisionSubtopic({
        revisionId: input.revisionId,
        subtopicId: input.subtopicId,
        status: input.status,
        reviewedBy: ACTOR,
      });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Proposition de sous-thème invalide")
);

export const addSubtopicAction = adminAction(
  subtopicAddInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await addMeasureRevisionSubtopic({
        measureId: input.measureId,
        revisionId: input.revisionId,
        subtopicId: input.subtopicId,
        addedBy: ACTOR,
      });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Sous-thème à ajouter invalide")
);
