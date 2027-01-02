"use server";

import { createHash } from "node:crypto";
import { z } from "zod";
import {
  MAX_SUBTOPICS_PER_REVISION,
  MEASURE_SUBTOPIC_TAXONOMY_VERSION,
} from "@/config/measure-subtopics";
import { parseTimecode } from "@/config/video-source";
import {
  MeasureAttribution,
  MeasureExtractionMethod,
  MeasurePrecision,
  MeasureRejectionReason,
  MeasureSourceKind,
  SourceTier,
  ThemeCategory,
} from "@/generated/prisma";
import { adminAction } from "@/lib/admin/action";
import { MeasureValidationError } from "@/lib/measures/errors";
import { reclassifyMeasureTheme } from "@/lib/measures/theme-reclassification";
import {
  createMeasure,
  depublishMeasure,
  discardMeasureRevision,
  draftMeasureRevision,
  publishMeasureRevision,
  rejectMeasureRevision,
  reviewMeasureRevision,
  withdrawMeasure,
} from "@/lib/measures/transitions";
import { assertHubMeasureCandidacy } from "../_data/candidacy-eligibility";
import { ACTOR, invalid, parseDate, revalidate, toFailure, type ActionResult } from "./shared";

/**
 * The schemas below fix the shape of each payload. They leave the wording of a refusal to the
 * transitions: an empty text or a missing source is a `MeasureValidationError` there, with the
 * sentence the reviewer reads.
 */
const sourceInputSchema = z.object({
  sourceKind: z.enum(MeasureSourceKind),
  tier: z.enum(SourceTier),
  url: z.string(),
  page: z.string().nullable(),
  /** Timecode typed by the editor ("22:41"), converted to seconds on the way in. */
  startAt: z.string().nullable().optional(),
  publishedAt: z.string(),
});

const revisionInputSchema = z.object({
  text: z.string(),
  details: z.string().nullable().optional(),
  precision: z.enum(MeasurePrecision).nullable(),
  validFrom: z.string(),
  extractionMethod: z.enum(MeasureExtractionMethod),
});

export type SourceInput = z.input<typeof sourceInputSchema>;
export type RevisionInput = z.input<typeof revisionInputSchema>;

const createMeasureInputSchema = z.object({
  candidacyId: z.string(),
  politicianId: z.string(),
  electionId: z.string(),
  theme: z.enum(ThemeCategory),
  attribution: z.enum(MeasureAttribution),
  revision: revisionInputSchema,
  sources: z.array(sourceInputSchema),
});

const draftRevisionInputSchema = z.object({
  measureId: z.string(),
  revision: revisionInputSchema,
  sources: z.array(sourceInputSchema),
  /** The `Measure.updatedAt` the page carried, in ISO form. */
  expectedUpdatedAt: z.string(),
  preserveEvidenceFromRevisionId: z.string().optional(),
});

const revisionRefInputSchema = z.object({ measureId: z.string(), revisionId: z.string() });

const rejectRevisionInputSchema = revisionRefInputSchema.extend({
  reason: z.enum(MeasureRejectionReason),
  detail: z.string().nullable(),
});

const publishRevisionInputSchema = revisionRefInputSchema.extend({
  /** The `Measure.updatedAt` the page carried, in ISO form. */
  expectedUpdatedAt: z.string(),
  /** Subtopics of the replaced text the publisher left ticked. */
  keepSubtopicIds: z.array(z.string()).max(MAX_SUBTOPICS_PER_REVISION).optional(),
});

const depublishMeasureInputSchema = z.object({
  measureId: z.string(),
  reason: z.string(),
  /** The `Measure.updatedAt` the page carried, in ISO form. */
  expectedUpdatedAt: z.string(),
});

const withdrawMeasureInputSchema = z.object({
  measureId: z.string(),
  withdrawnAt: z.string(),
  sourceUrl: z.string(),
  sourceLabel: z.string(),
  /** The `Measure.updatedAt` the page carried, in ISO form. */
  expectedUpdatedAt: z.string(),
});

const themeReclassificationInputSchema = z
  .object({
    measureId: z.string().min(1),
    targetTheme: z.string().min(1),
    rationale: z.string().trim().min(10).max(500),
    expectedUpdatedAt: z.string().min(1),
  })
  .strict();

function toRevision(input: z.output<typeof revisionInputSchema>) {
  return {
    text: input.text,
    details: input.details?.trim() || null,
    precision: input.precision,
    validFrom: parseDate(input.validFrom, "La date d'entrée en vigueur"),
    extractionMethod: input.extractionMethod,
    extractionConfidence: null,
    extractorVersion: null,
  };
}

function parseStartAt(value: string | null | undefined): number | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "") return null;
  const seconds = parseTimecode(trimmed);
  if (seconds === null) {
    throw new MeasureValidationError(
      "Le début du passage doit s'écrire minutes:secondes (22:41) ou heures:minutes:secondes (1:05:09)"
    );
  }
  return seconds;
}

function toSources(inputs: z.output<typeof sourceInputSchema>[]) {
  return inputs.map((source) => ({
    sourceKind: source.sourceKind,
    tier: source.tier,
    url: source.url.trim(),
    page: source.page?.trim() === "" ? null : (source.page ?? null),
    startAtSeconds: parseStartAt(source.startAt),
    publishedAt: parseDate(source.publishedAt, "La date de publication de la source"),
  }));
}

const INVALID_REQUEST = invalid("Requête invalide. Rechargez la page avant de recommencer.");

export const createMeasureAction = adminAction(
  createMeasureInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      // Server-side gate (#660): the candidacy must be 2027 + DECLARE + sourced. The election and
      // politician come FROM the candidacy, not from the payload, so a stale or tampered form cannot
      // bind the measure elsewhere.
      const eligible = await assertHubMeasureCandidacy(input.candidacyId);
      if (
        eligible.electionId !== input.electionId ||
        eligible.politicianId !== input.politicianId
      ) {
        return {
          ok: false,
          message:
            "La candidature sélectionnée ne correspond plus à cette élection ou ce politicien. Rechargez la page.",
        };
      }
      const { measureId } = await createMeasure({
        politicianId: eligible.politicianId,
        electionId: eligible.electionId,
        candidacyId: input.candidacyId,
        programEditionId: null,
        attribution: input.attribution,
        theme: input.theme,
        precedingMeasureId: null,
        revision: toRevision(input.revision),
        sources: toSources(input.sources),
      });
      revalidate(measureId);
      return { ok: true, measureId };
    } catch (error) {
      return toFailure(error);
    }
  },
  INVALID_REQUEST
);

export const draftRevisionAction = adminAction(
  draftRevisionInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await draftMeasureRevision({
        measureId: input.measureId,
        revision: toRevision(input.revision),
        sources: toSources(input.sources),
        expectedUpdatedAt: parseDate(input.expectedUpdatedAt, "La version attendue"),
        preserveEvidenceFromRevisionId: input.preserveEvidenceFromRevisionId,
        correctedBy: input.preserveEvidenceFromRevisionId ? ACTOR : undefined,
      });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  INVALID_REQUEST
);

export const rejectRevisionAction = adminAction(
  rejectRevisionInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await rejectMeasureRevision({ ...input, rejectedBy: ACTOR });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  INVALID_REQUEST
);

export const reviewRevisionAction = adminAction(
  revisionRefInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await reviewMeasureRevision({ ...input, reviewedBy: ACTOR });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  INVALID_REQUEST
);

export const discardRevisionAction = adminAction(
  revisionRefInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await discardMeasureRevision(input);
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  INVALID_REQUEST
);

export const publishRevisionAction = adminAction(
  publishRevisionInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await publishMeasureRevision({
        measureId: input.measureId,
        revisionId: input.revisionId,
        expectedUpdatedAt: parseDate(input.expectedUpdatedAt, "La version attendue"),
        publishedBy: ACTOR,
        keepSubtopicIds: input.keepSubtopicIds,
      });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  INVALID_REQUEST
);

export const depublishMeasureAction = adminAction(
  depublishMeasureInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await depublishMeasure({
        measureId: input.measureId,
        reason: input.reason,
        depublishedBy: ACTOR,
        expectedUpdatedAt: parseDate(input.expectedUpdatedAt, "La version attendue"),
      });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  INVALID_REQUEST
);

export const withdrawMeasureAction = adminAction(
  withdrawMeasureInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      await withdrawMeasure({
        measureId: input.measureId,
        withdrawnAt: parseDate(input.withdrawnAt, "La date de retrait"),
        sourceUrl: input.sourceUrl.trim(),
        sourceLabel: input.sourceLabel.trim(),
        expectedUpdatedAt: parseDate(input.expectedUpdatedAt, "La version attendue"),
      });
      revalidate(input.measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  INVALID_REQUEST
);

/**
 * A human moves one measure out of a historical theme. Only the themes that replaced it are
 * accepted, so this never becomes a general theme editor.
 */
export const reclassifyHistoricalThemeAction = adminAction(
  themeReclassificationInputSchema,
  async (input): Promise<ActionResult> => {
    try {
      const { measureId, targetTheme, rationale } = input;
      const decision = JSON.stringify({ measureId, targetTheme, rationale });
      await reclassifyMeasureTheme({
        measureId,
        targetTheme: targetTheme as ThemeCategory,
        expectedUpdatedAt: parseDate(input.expectedUpdatedAt, "Le jeton de version"),
        reclassifiedBy: ACTOR,
        fromHistoricalThemeOnly: true,
        evidence: {
          classifierVersion: "manual",
          taxonomyVersion: MEASURE_SUBTOPIC_TAXONOMY_VERSION,
          reportHash: createHash("sha256").update(decision).digest("hex"),
          confidence: 1,
          rationale,
        },
      });
      revalidate(measureId);
      return { ok: true };
    } catch (error) {
      return toFailure(error);
    }
  },
  invalid(
    "Reclassement invalide : choisir un thème et donner une justification de dix caractères au moins"
  )
);
