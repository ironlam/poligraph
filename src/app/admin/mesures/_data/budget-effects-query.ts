import type {
  MeasureBudgetEffectNature,
  MeasureBudgetEffectPeriod,
  MeasureBudgetEffectStatus,
} from "@/generated/prisma";
import { db } from "@/lib/db";
import { BUDGET_EFFECT_METHOD_CONCORDANT } from "@/lib/measures/budget-effects";
import {
  citesEuroAmount,
  EURO_AMOUNT_PREFILTER_TERMS,
  parseEuroAmount,
  splitEuroAmounts,
} from "@/lib/presidentielle/declared-amounts";
import { PUBLIC_CURRENT_MEASURE_WHERE } from "@/lib/presidentielle/publication";

export type BudgetEffectQueueView = "a-relire" | "validees";

export type BudgetEffectQueueItem = {
  measureId: string;
  revisionId: string;
  candidateName: string;
  text: string;
  /** The amounts the rule isolates in the text, with their value when it can be read. */
  amounts: Array<{ text: string; euros: number | null }>;
  effect: {
    nature: MeasureBudgetEffectNature;
    amountEuros: number | null;
    period: MeasureBudgetEffectPeriod;
    status: MeasureBudgetEffectStatus;
    /** Two independent automatic readings gave the same nature. */
    concordant: boolean;
    /** The version of the proposal on display; a batch validation is bound to it. */
    proposedAt: string;
  } | null;
};

export type BudgetEffectQueue = {
  items: BudgetEffectQueueItem[];
  pendingCount: number;
  approvedCount: number;
  /** The page served, clamped to the pages the view holds. */
  page: number;
  pageCount: number;
};

/** A reviewer's sitting. Validated labels stay in their view, so both views are paginated. */
export const BUDGET_EFFECT_QUEUE_PAGE_SIZE = 40;
/** Far above the published measures that cite an amount; a ceiling on the transfer. */
const SCAN_LIMIT = 2000;

/**
 * Published measures whose wording cites an amount in euros, split between those waiting for a
 * human decision (no label yet, or a suggestion) and those already validated. The same rule as the
 * public page decides what cites an amount.
 */
export async function queryBudgetEffectQueue(
  view: BudgetEffectQueueView,
  requestedPage = 1
): Promise<BudgetEffectQueue> {
  const rows = await db.measure.findMany({
    where: {
      ...PUBLIC_CURRENT_MEASURE_WHERE,
      publishedRevision: {
        is: {
          ...PUBLIC_CURRENT_MEASURE_WHERE.publishedRevision.is,
          OR: EURO_AMOUNT_PREFILTER_TERMS.map((term) => ({
            text: { contains: term, mode: "insensitive" as const },
          })),
        },
      },
    },
    orderBy: [{ candidacy: { candidateName: "asc" } }, { createdAt: "asc" }, { id: "asc" }],
    take: SCAN_LIMIT,
    select: {
      id: true,
      candidacy: { select: { candidateName: true } },
      publishedRevision: {
        select: {
          id: true,
          text: true,
          budgetEffect: {
            select: {
              nature: true,
              amountEuros: true,
              period: true,
              status: true,
              method: true,
              proposedAt: true,
            },
          },
        },
      },
    },
  });

  const items = rows.flatMap((row): BudgetEffectQueueItem[] => {
    const revision = row.publishedRevision;
    if (!revision || !citesEuroAmount(revision.text)) return [];
    return [
      {
        measureId: row.id,
        revisionId: revision.id,
        candidateName: row.candidacy?.candidateName ?? "Sans candidature",
        text: revision.text,
        amounts: splitEuroAmounts(revision.text)
          .filter((segment) => segment.isAmount)
          .map((segment) => ({ text: segment.text, euros: parseEuroAmount(segment.text) })),
        effect: revision.budgetEffect
          ? {
              nature: revision.budgetEffect.nature,
              // BigInt cannot cross to a client component.
              amountEuros:
                revision.budgetEffect.amountEuros === null
                  ? null
                  : Number(revision.budgetEffect.amountEuros),
              period: revision.budgetEffect.period,
              status: revision.budgetEffect.status,
              concordant: revision.budgetEffect.method === BUDGET_EFFECT_METHOD_CONCORDANT,
              proposedAt: revision.budgetEffect.proposedAt.toISOString(),
            }
          : null,
      },
    ];
  });

  const approved = items.filter((item) => item.effect?.status === "APPROVED");
  const pending = items.filter((item) => item.effect?.status !== "APPROVED");
  // Suggestions two readings agree on come first, then the others, then the measures with no
  // proposal: the reviewer starts with what a glance can settle. The sort is stable.
  const rank = (item: BudgetEffectQueueItem) =>
    item.effect === null ? 2 : item.effect.concordant ? 0 : 1;
  pending.sort((a, b) => rank(a) - rank(b));
  const selected = view === "validees" ? approved : pending;
  const pageCount = Math.max(1, Math.ceil(selected.length / BUDGET_EFFECT_QUEUE_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.trunc(requestedPage) || 1), pageCount);
  const start = (page - 1) * BUDGET_EFFECT_QUEUE_PAGE_SIZE;
  return {
    items: selected.slice(start, start + BUDGET_EFFECT_QUEUE_PAGE_SIZE),
    pendingCount: pending.length,
    approvedCount: approved.length,
    page,
    pageCount,
  };
}
