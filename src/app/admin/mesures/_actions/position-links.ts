"use server";

import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import {
  confirmMeasurePositionLink,
  createMeasurePositionLink,
  deleteMeasurePositionLink,
} from "@/services/measures/position-links";
import { ACTOR, invalid, revalidate, toFailure, type ActionResult } from "./shared";

const seenPairShape = {
  measureId: z.string().min(1),
  revisionId: z.string().min(1),
  otherMeasureId: z.string().min(1),
  otherRevisionId: z.string().min(1),
};

const createSchema = z
  .object({ ...seenPairShape, rationale: z.string().trim().min(1).max(1000) })
  .strict();
const confirmSchema = z.object({ ...seenPairShape, linkId: z.string().min(1) }).strict();
const deleteSchema = z.object({ linkId: z.string().min(1) }).strict();

/** The validation IS the creation: a reviewer read both texts, the block shows on both pages. */
export const createPositionLinkAction = adminAction(
  createSchema,
  async (input): Promise<ActionResult> => {
    try {
      await createMeasurePositionLink({ ...input, reviewedBy: ACTOR });
      revalidate(input.measureId);
      revalidate(input.otherMeasureId);
      return { ok: true, measureId: input.measureId };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Choisir une mesure et saisir une justification")
);

export const confirmPositionLinkAction = adminAction(
  confirmSchema,
  async (input): Promise<ActionResult> => {
    try {
      await confirmMeasurePositionLink({ ...input, reviewedBy: ACTOR });
      revalidate(input.measureId);
      revalidate(input.otherMeasureId);
      return { ok: true, measureId: input.measureId };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Confirmation invalide")
);

export const deletePositionLinkAction = adminAction(
  deleteSchema,
  async (input): Promise<ActionResult> => {
    try {
      const { measureIds } = await deleteMeasurePositionLink({ ...input, deletedBy: ACTOR });
      measureIds.forEach(revalidate);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Retrait invalide")
);
