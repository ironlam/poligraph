"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import {
  MAX_MEASURE_PUBLICATION_BATCH_SIZE,
  publishMeasureRevisionBatch,
  type MeasurePublicationBatchFailure,
} from "@/lib/measures/batch-publication";
import {
  MAX_MEASURE_REVIEW_BATCH_SIZE,
  reviewMeasureRevisionBatch,
  type MeasureReviewBatchFailure,
} from "@/lib/measures/batch-review";
import { ACTOR, parseDate, toFailure } from "./shared";

export type BatchActionResult =
  | { ok: true; publishedCount: number }
  | {
      ok: false;
      publishedCount: number;
      failures: MeasurePublicationBatchFailure[];
    };

export type BatchReviewActionResult =
  | { ok: true; reviewedCount: number }
  | { ok: false; reviewedCount: number; failures: MeasureReviewBatchFailure[] };

const batchKindSchema = z.enum(["FIRST_PUBLICATION", "CONTEXT_CORRECTION", "TEXT_CORRECTION"]);

const batchPublicationInputSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            measureId: z.string().min(1),
            revisionId: z.string().min(1),
            expectedUpdatedAt: z.string().min(1),
            batchKind: batchKindSchema,
          })
          .strict()
      )
      .min(1)
      .max(MAX_MEASURE_PUBLICATION_BATCH_SIZE),
  })
  .strict();

const batchReviewInputSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            measureId: z.string().min(1),
            revisionId: z.string().min(1),
            batchKind: batchKindSchema,
          })
          .strict()
      )
      .min(1)
      .max(MAX_MEASURE_REVIEW_BATCH_SIZE),
  })
  .strict();

function reviewFailure(message: string): BatchReviewActionResult {
  return {
    ok: false,
    reviewedCount: 0,
    failures: [
      { measureId: "batch", revisionId: "batch", batchKind: "FIRST_PUBLICATION", message },
    ],
  };
}

function publicationFailure(message: string, stale: boolean): BatchActionResult {
  return {
    ok: false,
    publishedCount: 0,
    failures: [{ measureId: "batch", revisionId: "batch", message, stale }],
  };
}

/**
 * The whole payload is validated before the first review. A malformed trailing row must not leave
 * a valid prefix marked as reviewed.
 */
export const reviewDraftBatchAction = adminAction(
  batchReviewInputSchema,
  async (input): Promise<BatchReviewActionResult> => {
    try {
      const result = await reviewMeasureRevisionBatch(input.items, ACTOR);

      revalidatePath("/admin/mesures");
      for (const item of input.items) revalidatePath(`/admin/mesures/${item.measureId}`);

      return result.failures.length === 0
        ? { ok: true, reviewedCount: result.reviewedCount }
        : { ok: false, reviewedCount: result.reviewedCount, failures: result.failures };
    } catch (error) {
      const failure = toFailure(error);
      if (failure.ok) throw new Error("Résultat d'échec incohérent");
      return reviewFailure(failure.message);
    }
  },
  {
    onInvalid: () =>
      reviewFailure(
        `Le lot doit contenir entre 1 et ${MAX_MEASURE_REVIEW_BATCH_SIZE} éléments valides`
      ),
  }
);

/**
 * The complete request is parsed before the first write, so malformed trailing input cannot leave
 * a valid prefix published and then fail validation halfway through the lot.
 */
export const publishReviewedBatchAction = adminAction(
  batchPublicationInputSchema,
  async (input): Promise<BatchActionResult> => {
    try {
      const items = input.items.map((item) => ({
        measureId: item.measureId,
        revisionId: item.revisionId,
        expectedUpdatedAt: parseDate(item.expectedUpdatedAt, "La version attendue"),
        batchKind: item.batchKind,
      }));
      const result = await publishMeasureRevisionBatch(items, ACTOR);

      revalidatePath("/admin/mesures");
      for (const item of items) revalidatePath(`/admin/mesures/${item.measureId}`);

      return result.failures.length === 0
        ? { ok: true, publishedCount: result.publishedCount }
        : { ok: false, publishedCount: result.publishedCount, failures: result.failures };
    } catch (error) {
      const failure = toFailure(error);
      if (failure.ok) throw new Error("Résultat d'échec incohérent");
      return publicationFailure(failure.message, failure.stale ?? false);
    }
  },
  {
    onInvalid: () =>
      publicationFailure(
        `Le lot doit contenir entre 1 et ${MAX_MEASURE_PUBLICATION_BATCH_SIZE} éléments valides`,
        false
      ),
  }
);
