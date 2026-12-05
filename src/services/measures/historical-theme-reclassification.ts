import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { MEASURE_SUBTOPIC_TAXONOMY_VERSION } from "@/config/measure-subtopics";
import type { ThemeCategory } from "@/generated/prisma";
import { db } from "@/lib/db";
import {
  MAX_THEME_RECLASSIFICATION_BATCH_SIZE,
  reclassifyMeasureThemeBatch,
  type ThemeReclassificationBatchFailure,
} from "@/lib/measures/theme-reclassification";
import {
  HISTORICAL_THEMES,
  HISTORICAL_THEME_SUCCESSORS,
  type HistoricalPresidentialTheme,
} from "@/lib/presidentielle/themes";
import {
  classifyPresidentialTheme,
  PRESIDENTIAL_THEME_CLASSIFIER_VERSION,
  type PresidentialClassificationResult,
} from "@/services/promises/theme-classifier";

/**
 * Empties a historical presidential theme (one that was split into finer themes) in two steps:
 * a dry run asks the theme classifier where each remaining measure belongs and writes a report,
 * then an apply replays that exact report through reclassifyMeasureTheme. Nothing is written
 * between the two, so a human can read the report first.
 */
export const HISTORICAL_THEME_RECLASSIFIER = "script:reclassify-historical-theme";
export const DEFAULT_MIN_CONFIDENCE = 0.8;

const decisionSchema = z.object({
  measureId: z.string().min(1),
  slug: z.string().min(1),
  sourceUpdatedAt: z.iso.datetime(),
  excerpt: z.string(),
  /** MOVE is applied. REVIEW stays in the historical theme for a human decision in the admin. */
  outcome: z.enum(["MOVE", "REVIEW"]),
  targetTheme: z.string().nullable(),
  confidence: z.number().min(0).max(1).nullable(),
  reason: z.string(),
});

const reportSchema = z.object({
  schemaVersion: z.literal(1),
  runId: z.uuid(),
  createdAt: z.iso.datetime(),
  classifierVersion: z.string().min(1),
  taxonomyVersion: z.string().min(1),
  parameters: z.object({
    election: z.string().min(1),
    theme: z.enum(HISTORICAL_THEMES),
    limit: z.number().int().min(1).max(MAX_THEME_RECLASSIFICATION_BATCH_SIZE),
    after: z.string().nullable(),
    minConfidence: z.number().min(0).max(1),
  }),
  remainingBefore: z.number().int().min(0),
  nextAfter: z.string().nullable(),
  decisions: z.array(decisionSchema).max(MAX_THEME_RECLASSIFICATION_BATCH_SIZE),
});

export type HistoricalThemeDecision = z.infer<typeof decisionSchema>;
export type HistoricalThemeReport = z.infer<typeof reportSchema>;

export function parseHistoricalThemeReport(value: unknown): HistoricalThemeReport {
  return reportSchema.parse(value);
}

type Classify = (text: string) => Promise<PresidentialClassificationResult | null>;

/** Pure: one classifier answer to one decision. Only the successors of the split are accepted. */
export function decideHistoricalTheme(
  theme: HistoricalPresidentialTheme,
  result: PresidentialClassificationResult | null,
  minConfidence: number
): Pick<HistoricalThemeDecision, "outcome" | "targetTheme" | "confidence" | "reason"> {
  if (!result) {
    return {
      outcome: "REVIEW",
      targetTheme: null,
      confidence: null,
      reason: "Le classificateur n'a pas répondu",
    };
  }
  const successors: readonly ThemeCategory[] = HISTORICAL_THEME_SUCCESSORS[theme];
  if (!successors.includes(result.theme)) {
    return {
      outcome: "REVIEW",
      targetTheme: result.theme,
      confidence: result.confidence,
      reason: "Thème proposé hors du découpage de l'ancien thème",
    };
  }
  if (result.confidence < minConfidence) {
    return {
      outcome: "REVIEW",
      targetTheme: result.theme,
      confidence: result.confidence,
      reason: "Confiance inférieure au seuil",
    };
  }
  return {
    outcome: "MOVE",
    targetTheme: result.theme,
    confidence: result.confidence,
    reason: "Classificateur de thème présidentiel",
  };
}

export async function generateHistoricalThemeDryRun(
  input: {
    electionSlug: string;
    theme: HistoricalPresidentialTheme;
    limit: number;
    after?: string;
    minConfidence?: number;
  },
  classify: Classify = classifyPresidentialTheme
): Promise<HistoricalThemeReport> {
  const minConfidence = input.minConfidence ?? DEFAULT_MIN_CONFIDENCE;
  const where = { theme: input.theme, election: { slug: input.electionSlug } } as const;

  // Two reads in series: the script shares the small production pool with the site.
  const remainingBefore = await db.measure.count({ where });
  const measures = await db.measure.findMany({
    where: { ...where, ...(input.after ? { id: { gt: input.after } } : {}) },
    orderBy: { id: "asc" },
    take: input.limit,
    select: {
      id: true,
      slug: true,
      updatedAt: true,
      publicationStatus: true,
      publishedRevision: { select: { text: true } },
      latestRevision: { select: { text: true } },
    },
  });

  const decisions: HistoricalThemeDecision[] = [];
  // One call at a time: a few hundred short prompts, and no burst on the model quota.
  for (const measure of measures) {
    // What the public reads when the measure is published, the working draft otherwise.
    const text =
      (measure.publicationStatus === "PUBLISHED" ? measure.publishedRevision?.text : null) ??
      measure.latestRevision?.text ??
      measure.publishedRevision?.text ??
      null;
    const base = {
      measureId: measure.id,
      slug: measure.slug,
      sourceUpdatedAt: measure.updatedAt.toISOString(),
      excerpt: (text ?? "").slice(0, 200),
    };
    if (!text) {
      decisions.push({
        ...base,
        outcome: "REVIEW",
        targetTheme: null,
        confidence: null,
        reason: "Aucune formulation à classer",
      });
      continue;
    }
    decisions.push({
      ...base,
      ...decideHistoricalTheme(input.theme, await classify(text), minConfidence),
    });
  }

  return {
    schemaVersion: 1,
    runId: randomUUID(),
    createdAt: new Date().toISOString(),
    classifierVersion: PRESIDENTIAL_THEME_CLASSIFIER_VERSION,
    taxonomyVersion: MEASURE_SUBTOPIC_TAXONOMY_VERSION,
    parameters: {
      election: input.electionSlug,
      theme: input.theme,
      limit: input.limit,
      after: input.after ?? null,
      minConfidence,
    },
    remainingBefore,
    nextAfter: measures.length === input.limit ? measures.at(-1)!.id : null,
    decisions,
  };
}

export function hashHistoricalThemeReport(rawReport: string): string {
  return createHash("sha256").update(rawReport).digest("hex");
}

/**
 * Applies the MOVE decisions of one report. The hash of the file as read ties every audit entry
 * to the report a human could inspect, and the update token refuses a measure edited since.
 */
export async function applyHistoricalThemeReport(
  rawReport: string,
  reclassifyBatch: typeof reclassifyMeasureThemeBatch = reclassifyMeasureThemeBatch
): Promise<{
  runId: string;
  changedCount: number;
  unchangedCount: number;
  leftForReview: number;
  failures: ThemeReclassificationBatchFailure[];
}> {
  const report = parseHistoricalThemeReport(JSON.parse(rawReport));
  const reportHash = hashHistoricalThemeReport(rawReport);
  const successors: readonly string[] = HISTORICAL_THEME_SUCCESSORS[report.parameters.theme];

  const moves = report.decisions.filter((decision) => decision.outcome === "MOVE");
  const leftForReview = report.decisions.length - moves.length;
  if (moves.length === 0) {
    return { runId: report.runId, changedCount: 0, unchangedCount: 0, leftForReview, failures: [] };
  }

  const result = await reclassifyBatch(
    moves.map((decision) => {
      if (
        decision.targetTheme === null ||
        decision.confidence === null ||
        !successors.includes(decision.targetTheme)
      ) {
        throw new Error(`Décision invalide dans le rapport pour la mesure ${decision.measureId}`);
      }
      return {
        measureId: decision.measureId,
        targetTheme: decision.targetTheme as ThemeCategory,
        expectedUpdatedAt: new Date(decision.sourceUpdatedAt),
        reclassifiedBy: HISTORICAL_THEME_RECLASSIFIER,
        fromHistoricalThemeOnly: true,
        evidence: {
          classifierVersion: report.classifierVersion,
          taxonomyVersion: report.taxonomyVersion,
          reportHash,
          confidence: decision.confidence,
          rationale: `${decision.reason}, rapport ${report.runId}`,
        },
      };
    })
  );

  return { runId: report.runId, leftForReview, ...result };
}
