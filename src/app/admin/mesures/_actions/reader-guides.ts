"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import { MeasureValidationError } from "@/lib/measures/errors";
import {
  deactivateReaderGuide,
  proposeReaderGuidesForRevision,
  publishReaderGuide,
  reviewReaderGuideMention,
  saveReaderGuideDraft,
} from "@/lib/measures/reader-guides";
import {
  ACTOR,
  getAuditRequestMetadata,
  invalid,
  revalidate,
  revisionTargetSchema,
  toFailure,
  type ActionResult,
} from "./shared";

const readerGuideReviewInputSchema = z
  .object({
    measureId: z.string().min(1),
    mentionId: z.string().min(1),
    guideId: z.string().min(1).optional(),
    status: z.enum(["APPROVED", "REJECTED"]),
  })
  .strict();

const readerGuideDraftInputSchema = z
  .object({
    id: z.string().min(1).optional(),
    slug: z.string().min(1).max(120),
    label: z.string().min(3).max(160),
    definition: z.string().min(40).max(2_000),
    aliases: z.array(z.string().max(160)).max(30),
    sourceKind: z.enum(["OFFICIAL_INSTITUTION", "PROGRAM_SOURCE"]),
    sourceUrl: z.string().url().max(2_000),
    sourceLabel: z.string().min(3).max(300),
    sourcePublisher: z.string().min(3).max(200),
    sourceRevisionId: z.string().min(1).nullable().optional(),
  })
  .strict();

const readerGuideTargetInputSchema = z.object({ guideId: z.string().min(1) }).strict();

export const proposeReaderGuidesAction = adminAction(
  revisionTargetSchema,
  async (input): Promise<ActionResult> => {
    try {
      const requestMetadata = await getAuditRequestMetadata();
      await proposeReaderGuidesForRevision(input.revisionId, ACTOR, requestMetadata);
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      if (error instanceof MeasureValidationError) return toFailure(error);
      return { ok: false, message: "L’analyse automatique a échoué. Réessayez plus tard." };
    }
  },
  invalid("Révision à analyser invalide")
);

export const reviewReaderGuideMentionAction = adminAction(
  readerGuideReviewInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      const requestMetadata = await getAuditRequestMetadata();
      await reviewReaderGuideMention({
        mentionId: input.mentionId,
        guideId: input.guideId,
        status: input.status,
        reviewedBy: ACTOR,
        ...requestMetadata,
      });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Proposition de repère invalide")
);

export const saveReaderGuideDraftAction = adminAction(
  readerGuideDraftInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      const requestMetadata = await getAuditRequestMetadata();
      const id = await saveReaderGuideDraft(input, ACTOR, requestMetadata);
      revalidatePath("/admin/mesures/reperes");
      return { ok: true, measureId: id };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Le brouillon de repère est invalide")
);

export const publishReaderGuideAction = adminAction(
  readerGuideTargetInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      const requestMetadata = await getAuditRequestMetadata();
      await publishReaderGuide(input.guideId, ACTOR, requestMetadata);
      revalidatePath("/admin/mesures/reperes");
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Repère invalide")
);

export const deactivateReaderGuideAction = adminAction(
  readerGuideTargetInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      const requestMetadata = await getAuditRequestMetadata();
      await deactivateReaderGuide(input.guideId, ACTOR, requestMetadata);
      revalidatePath("/admin/mesures/reperes");
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Repère invalide")
);
