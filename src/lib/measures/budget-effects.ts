import type { MeasureBudgetEffectNature, MeasureBudgetEffectPeriod } from "@/generated/prisma";
import {
  BUDGET_EFFECT_NATURES,
  BUDGET_EFFECT_PERIODS,
} from "@/lib/presidentielle/budget-effect-natures";
import {
  MEASURE_BUDGET_EFFECT_NATURE_DESCRIPTIONS,
  MEASURE_BUDGET_EFFECT_PERIOD_LABELS,
} from "@/config/labels";
import { callMistral, extractMistralText, parseMistralJSON } from "@/lib/api/mistral";
import { db, type DbTransactionClient } from "@/lib/db";
import { invalidateMeasureTags } from "@/lib/measures/cache";
import { MeasureValidationError } from "@/lib/measures/errors";
import {
  citesEuroAmount,
  parseEuroAmount,
  splitEuroAmounts,
} from "@/lib/presidentielle/declared-amounts";

/**
 * The « effet budgétaire déclaré » label of a measure revision.
 *
 * It says what kind of amount the reviewed wording cites: a spending, a saving, a revenue, a tax
 * cut, or a mere reference figure. It never estimates anything: the amount is the candidate's, and
 * only a text that cites an amount in euros can carry a label.
 *
 * The automatic pass classifies among closed choices and points at one of the amounts the rule
 * already isolated. It never writes a number itself, so a suggested amount is always a figure
 * present in the text. Suggestions stay private; a public surface reads APPROVED rows only, and
 * APPROVED is written by `reviewMeasureBudgetEffect` alone.
 */

const CLASSIFIER_MODEL = "mistral-small-latest";
const CLASSIFIER_REVISION = "v1";

/** Above the whole of French public spending: a typing slip, not an announcement. */
export const MAX_BUDGET_EFFECT_AMOUNT_EUROS = 5_000_000_000_000;

export type BudgetEffectValues = {
  nature: MeasureBudgetEffectNature;
  amountEuros: number | null;
  period: MeasureBudgetEffectPeriod;
};

/**
 * The invariants of a label, in one place for the suggestion and for the review. The database
 * carries the first two as CHECK constraints; this is what gives the reviewer a sentence.
 */
export function normalizeBudgetEffect(input: BudgetEffectValues): BudgetEffectValues {
  if (!(BUDGET_EFFECT_NATURES as readonly string[]).includes(input.nature)) {
    throw new MeasureValidationError("Nature de l’effet budgétaire inconnue");
  }
  if (!(BUDGET_EFFECT_PERIODS as readonly string[]).includes(input.period)) {
    throw new MeasureValidationError("Durée de l’effet budgétaire inconnue");
  }
  if (input.nature === "MONTANT_DE_REFERENCE") {
    // A threshold or a wage is not an amount for public accounts, whatever the form sent.
    return { nature: input.nature, amountEuros: null, period: "NON_PRECISEE" };
  }
  if (input.amountEuros !== null) {
    if (
      !Number.isSafeInteger(input.amountEuros) ||
      input.amountEuros <= 0 ||
      input.amountEuros > MAX_BUDGET_EFFECT_AMOUNT_EUROS
    ) {
      throw new MeasureValidationError("Montant invalide : un nombre entier d’euros est attendu");
    }
  }
  return { nature: input.nature, amountEuros: input.amountEuros, period: input.period };
}

function sanitizeMeasureText(value: string): string {
  return value
    .replace(/["\n\r]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2_000);
}

type Classification = { suggestion: BudgetEffectValues; classifierVersion: string };

async function classifyBudgetEffect(text: string): Promise<Classification | null> {
  const amounts = splitEuroAmounts(text)
    .filter((segment) => segment.isAmount)
    .map((segment) => segment.text);
  if (amounts.length === 0) return null;

  const natures = BUDGET_EFFECT_NATURES.map(
    (nature) => `${nature}: ${MEASURE_BUDGET_EFFECT_NATURE_DESCRIPTIONS[nature]}`
  ).join("\n");
  const periods = BUDGET_EFFECT_PERIODS.map(
    (period) => `${period}: ${MEASURE_BUDGET_EFFECT_PERIOD_LABELS[period]}`
  ).join("\n");
  const numbered = amounts.map((amount, index) => `${index}: ${amount}`).join("\n");

  const prompt = `Classe uniquement le texte de mesure fourni. N'infère ni parti, ni candidat, ni intention, et n'évalue ni le coût réel ni la faisabilité. Dis seulement ce que le texte annonce pour les comptes publics.

<natures>
${natures}
</natures>

<durees>
${periods}
</durees>

<mesure>
${sanitizeMeasureText(text)}
</mesure>

<montants>
${numbered}
</montants>

Choisis une nature. Choisis le numéro du montant qui résume l'effet annoncé, ou null si aucun montant seul ne le résume ou si la nature est MONTANT_DE_REFERENCE. Choisis la durée à laquelle ce montant se rapporte selon le texte.

Réponds uniquement avec un objet JSON de cette forme :
{"nature":"DEPENSE_NOUVELLE","amountIndex":0,"period":"PAR_AN"}`;

  const response = await callMistral([{ role: "user", content: prompt }], {
    model: CLASSIFIER_MODEL,
    maxTokens: 100,
    temperature: 0,
    responseFormat: { type: "json_object" },
  });
  const answer = parseMistralJSON<{
    nature?: unknown;
    amountIndex?: unknown;
    period?: unknown;
  }>(extractMistralText(response));

  const nature = BUDGET_EFFECT_NATURES.find((value) => value === answer.nature);
  if (nature === undefined) return null;
  const period = BUDGET_EFFECT_PERIODS.find((value) => value === answer.period) ?? "NON_PRECISEE";
  const index = answer.amountIndex;
  const pointed =
    typeof index === "number" && Number.isInteger(index) && index >= 0 && index < amounts.length
      ? parseEuroAmount(amounts[index]!)
      : null;

  const resolvedModel = response.model?.trim() || CLASSIFIER_MODEL;
  try {
    return {
      suggestion: normalizeBudgetEffect({ nature, amountEuros: pointed, period }),
      classifierVersion: `${resolvedModel}:${CLASSIFIER_REVISION}`,
    };
  } catch {
    // An amount the text cites but that fails the bounds: suggest the nature and let a human read.
    return {
      suggestion: normalizeBudgetEffect({ nature, amountEuros: null, period }),
      classifierVersion: `${resolvedModel}:${CLASSIFIER_REVISION}`,
    };
  }
}

export type ProposeBudgetEffectResult =
  | { revisionId: string; outcome: "SUGGESTED"; suggestion: BudgetEffectValues }
  | { revisionId: string; outcome: "NO_AMOUNT" | "ALREADY_REVIEWED" | "NO_ANSWER" };

/** Revisions the automatic pass already saw, so a label a reviewer removed is not proposed again. */
export async function getPreviouslyProposedBudgetEffectRevisionIds(): Promise<string[]> {
  const attempts = await db.auditLog.findMany({
    where: { action: "PROPOSE_BUDGET_EFFECT", entityType: "MeasureRevision" },
    select: { entityId: true },
    distinct: ["entityId"],
  });
  return attempts.map((attempt) => attempt.entityId);
}

export async function proposeMeasureBudgetEffect(
  revisionId: string,
  options: { dryRun?: boolean; proposedBy?: string } = {}
): Promise<ProposeBudgetEffectResult> {
  const revision = await db.measureRevision.findUnique({
    where: { id: revisionId },
    select: { id: true, text: true, budgetEffect: { select: { status: true } } },
  });
  if (!revision) throw new MeasureValidationError("Révision introuvable");
  if (!citesEuroAmount(revision.text)) return { revisionId, outcome: "NO_AMOUNT" };
  if (revision.budgetEffect?.status === "APPROVED") {
    return { revisionId, outcome: "ALREADY_REVIEWED" };
  }

  const classification = await classifyBudgetEffect(revision.text);
  if (classification === null) return { revisionId, outcome: "NO_ANSWER" };
  const { suggestion, classifierVersion } = classification;
  if (options.dryRun) return { revisionId, outcome: "SUGGESTED", suggestion };

  const written = await db.$transaction(async (tx) => {
    const data = {
      nature: suggestion.nature,
      amountEuros: suggestion.amountEuros === null ? null : BigInt(suggestion.amountEuros),
      period: suggestion.period,
      status: "SUGGESTED" as const,
      method: "AI_ASSISTED",
      classifierVersion,
      proposedAt: new Date(),
    };
    // A validation can land between the read above and this write: the suggestion must never
    // replace it, so the update is conditional and the create tolerates the race.
    const updated = await tx.measureBudgetEffect.updateMany({
      where: { revisionId, status: "SUGGESTED" },
      data,
    });
    if (updated.count === 0) {
      const created = await tx.measureBudgetEffect.createMany({
        data: [{ revisionId, ...data }],
        skipDuplicates: true,
      });
      if (created.count === 0) return false;
    }
    await tx.auditLog.create({
      data: {
        action: "PROPOSE_BUDGET_EFFECT",
        entityType: "MeasureRevision",
        entityId: revisionId,
        changes: { ...suggestion, classifierVersion },
        userId: options.proposedBy ?? "system",
      },
    });
    return true;
  });

  return written
    ? { revisionId, outcome: "SUGGESTED", suggestion }
    : { revisionId, outcome: "ALREADY_REVIEWED" };
}

type ReviewMetadata = { reviewedBy: string; ipAddress?: string; userAgent?: string };

async function loadActiveRevision(tx: DbTransactionClient, revisionId: string) {
  const revision = await tx.measureRevision.findUnique({
    where: { id: revisionId },
    select: {
      id: true,
      text: true,
      discardedAt: true,
      supersededAt: true,
      rejectedAt: true,
      measure: { select: { id: true, electionId: true } },
      budgetEffect: {
        select: { nature: true, amountEuros: true, period: true, status: true, method: true },
      },
    },
  });
  if (!revision) throw new MeasureValidationError("Révision introuvable");
  if (revision.discardedAt || revision.supersededAt || revision.rejectedAt) {
    throw new MeasureValidationError("Cette révision n’est plus active");
  }
  return revision;
}

/**
 * The human decision, and the only writer of APPROVED. The reviewer confirms or corrects the
 * suggestion; with no suggestion the same call records a manual label.
 */
export async function reviewMeasureBudgetEffect(
  input: { revisionId: string } & BudgetEffectValues & ReviewMetadata
): Promise<void> {
  const values = normalizeBudgetEffect(input);
  const measure = await db.$transaction(async (tx) => {
    const revision = await loadActiveRevision(tx, input.revisionId);
    if (!citesEuroAmount(revision.text)) {
      throw new MeasureValidationError("Le texte de cette mesure ne cite aucun montant en euros");
    }
    const previous = revision.budgetEffect;
    const data = {
      nature: values.nature,
      amountEuros: values.amountEuros === null ? null : BigInt(values.amountEuros),
      period: values.period,
      status: "APPROVED" as const,
      reviewedAt: new Date(),
      reviewedBy: input.reviewedBy,
    };
    await tx.measureBudgetEffect.upsert({
      where: { revisionId: input.revisionId },
      update: data,
      create: {
        revisionId: input.revisionId,
        ...data,
        method: "MANUAL",
        classifierVersion: "manual",
      },
    });
    await tx.auditLog.create({
      data: {
        action: "REVIEW_BUDGET_EFFECT",
        entityType: "MeasureRevision",
        entityId: input.revisionId,
        changes: {
          before: previous
            ? {
                nature: previous.nature,
                amountEuros: previous.amountEuros === null ? null : Number(previous.amountEuros),
                period: previous.period,
                status: previous.status,
              }
            : null,
          after: values,
        },
        userId: input.reviewedBy,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      },
    });
    return revision.measure;
  });

  invalidateMeasureTags(measure.id, measure.electionId);
}

/** A reviewer decides the measure carries no label: the suggestion, or the approval, is removed. */
export async function removeMeasureBudgetEffect(
  input: { revisionId: string } & ReviewMetadata
): Promise<void> {
  const measure = await db.$transaction(async (tx) => {
    const revision = await tx.measureRevision.findUnique({
      where: { id: input.revisionId },
      select: {
        measure: { select: { id: true, electionId: true } },
        budgetEffect: { select: { nature: true, status: true } },
      },
    });
    if (!revision?.budgetEffect) {
      throw new MeasureValidationError("Cette étiquette a déjà été retirée");
    }
    await tx.measureBudgetEffect.delete({ where: { revisionId: input.revisionId } });
    await tx.auditLog.create({
      data: {
        action: "REMOVE_BUDGET_EFFECT",
        entityType: "MeasureRevision",
        entityId: input.revisionId,
        changes: { nature: revision.budgetEffect.nature, status: revision.budgetEffect.status },
        userId: input.reviewedBy,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      },
    });
    return revision.measure;
  });

  invalidateMeasureTags(measure.id, measure.electionId);
}
