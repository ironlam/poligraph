"use server";

import { z } from "zod";
import { QUALIFICATION_KIND_LABELS } from "@/config/labels";
import { QualificationKind, SimilarityConclusion } from "@/generated/prisma";
import { adminAction } from "@/lib/admin/action";
import { createQualification, createSimilarityAssessment } from "@/lib/measures/assessments";
import { ACTOR, invalid, revalidate, toFailure, type ActionResult } from "./shared";

const qualificationInputSchema = z.object({
  measureId: z.string(),
  revisionId: z.string(),
  kind: z.enum(QualificationKind),
  rationale: z.string(),
  sourceUrl: z.string().nullable(),
  sourceLabel: z.string().nullable(),
});

const similarityAssessmentInputSchema = z.object({
  measureId: z.string(),
  revisionId: z.string(),
  comparedCorpusVersion: z.string(),
  conclusion: z.enum(SimilarityConclusion),
  rationale: z.string(),
  equivalentRevisionIds: z.array(z.string()),
});

/**
 * A dated editorial conclusion on ONE formulation.
 *
 * No version token, and that is deliberate: a qualification writes a child table and leaves
 * `Measure.updatedAt` untouched, so the token would protect nothing here. The revision is targeted
 * explicitly instead, which is the guarantee that matters: a conclusion belongs to the text it was
 * drawn from.
 *
 * No update path either. Several dated conclusions on the same revision can be legitimate, so a
 * second reading is a second row, not an edit of the first.
 */
export const createQualificationAction = adminAction(
  qualificationInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await createQualification({
        measureRevisionId: input.revisionId,
        kind: input.kind,
        // The label follows the enum rather than being typed: two different wordings for the same
        // qualification would make the opposable definitions unopposable.
        label: QUALIFICATION_KIND_LABELS[input.kind],
        rationale: input.rationale,
        sourceUrl: input.sourceUrl,
        sourceLabel: input.sourceLabel,
        assessedBy: ACTOR,
      });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Qualification invalide")
);

/** Same reasoning as above: attached to one revision, never edited in place. */
export const createSimilarityAssessmentAction = adminAction(
  similarityAssessmentInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await createSimilarityAssessment({
        measureRevisionId: input.revisionId,
        comparedCorpusVersion: input.comparedCorpusVersion,
        conclusion: input.conclusion,
        rationale: input.rationale,
        assessedBy: ACTOR,
        equivalentRevisionIds: input.equivalentRevisionIds,
      });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid("Comparaison invalide")
);
