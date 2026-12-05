"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  MEASURE_BUDGET_EFFECT_NATURE_DESCRIPTIONS,
  MEASURE_BUDGET_EFFECT_NATURE_LABELS,
  MEASURE_BUDGET_EFFECT_PERIOD_LABELS,
} from "@/config/labels";
import type { MeasureBudgetEffectNature, MeasureBudgetEffectPeriod } from "@/generated/prisma";
import {
  BUDGET_EFFECT_NATURES,
  BUDGET_EFFECT_PERIODS,
} from "@/lib/presidentielle/budget-effect-natures";
import { formatEuroAmount } from "@/lib/presidentielle/declared-amounts";
import {
  approveBudgetEffectBatchAction,
  proposeBudgetEffectAction,
  removeBudgetEffectAction,
  reviewBudgetEffectAction,
  type ActionResult,
} from "../actions";
import type { BudgetEffectQueueItem } from "../_data/budget-effects-query";

const NATURES = BUDGET_EFFECT_NATURES;
const PERIODS = BUDGET_EFFECT_PERIODS;
const NO_AMOUNT = "";

/**
 * The amounts a reviewer can attach: those the text cites, and nothing typed by hand, so a label
 * can never carry a figure the candidate did not write. A value already recorded that the text no
 * longer cites (a carried-forward label) stays selectable so the reviewer sees it and decides.
 */
function amountChoices(item: BudgetEffectQueueItem): Array<{ euros: number; label: string }> {
  const choices = new Map<number, string>();
  for (const amount of item.amounts) {
    if (amount.euros !== null && !choices.has(amount.euros)) {
      choices.set(amount.euros, `${amount.text} (${formatEuroAmount(amount.euros)})`);
    }
  }
  const recorded = item.effect?.amountEuros ?? null;
  if (recorded !== null && !choices.has(recorded)) {
    choices.set(recorded, `${formatEuroAmount(recorded)} (enregistré, absent du texte)`);
  }
  return [...choices].map(([euros, label]) => ({ euros, label }));
}

/** The suggestion as one line, so a list of them can be read at a glance before a batch. */
function suggestionSummary(effect: NonNullable<BudgetEffectQueueItem["effect"]>): string {
  const parts = [MEASURE_BUDGET_EFFECT_NATURE_LABELS[effect.nature]];
  if (effect.amountEuros !== null) parts.push(formatEuroAmount(effect.amountEuros));
  if (effect.nature !== "MONTANT_DE_REFERENCE") {
    parts.push(MEASURE_BUDGET_EFFECT_PERIOD_LABELS[effect.period]);
  }
  return parts.join(", ");
}

function ReviewItem({
  item,
  selected,
  onToggle,
}: {
  item: BudgetEffectQueueItem;
  /** Undefined when the item cannot join a batch: no suggestion, or already validated. */
  selected?: boolean;
  onToggle?: (checked: boolean) => void;
}) {
  const router = useRouter();
  const formId = useId();
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);
  const choices = amountChoices(item);
  const [nature, setNature] = useState<MeasureBudgetEffectNature | null>(
    item.effect?.nature ?? null
  );
  const [amount, setAmount] = useState<string>(
    item.effect?.amountEuros != null ? String(item.effect.amountEuros) : NO_AMOUNT
  );
  const [period, setPeriod] = useState<MeasureBudgetEffectPeriod>(
    item.effect?.period ?? "NON_PRECISEE"
  );
  const isReference = nature === "MONTANT_DE_REFERENCE";
  const target = { measureId: item.measureId, revisionId: item.revisionId };

  function run(action: () => Promise<ActionResult>): void {
    setFailure(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setFailure(result.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <li className="space-y-3 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-bold">{item.candidateName}</p>
        <p className="text-xs text-muted-foreground">
          {item.effect === null
            ? "Aucune proposition"
            : item.effect.status === "APPROVED"
              ? "Validée"
              : "Proposition automatique"}
        </p>
      </div>
      <p className="max-w-3xl text-sm leading-relaxed">{item.text}</p>

      {failure && (
        <p
          role="alert"
          className="rounded border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {failure}
        </p>
      )}

      {selected !== undefined && item.effect && (
        <div className="space-y-1 rounded border border-border bg-muted/40 p-3">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold">
            <input
              type="checkbox"
              checked={selected}
              onChange={(event) => onToggle?.(event.target.checked)}
              className="h-5 w-5"
            />
            {suggestionSummary(item.effect)}
          </label>
          <p className="text-xs text-muted-foreground">
            {item.effect.concordant
              ? "Deux analyses automatiques concordent."
              : "Pas de concordance entre deux analyses automatiques : à lire de près."}
          </p>
        </div>
      )}

      <details open={selected === undefined}>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-primary">
          {selected === undefined ? "Étiquette" : "Corriger cette proposition"}
        </summary>
        <div className="space-y-3 pt-2">
          <fieldset className="space-y-1">
            <legend className="text-sm font-bold">Ce que le texte annonce</legend>
            {NATURES.map((value) => (
              <label
                key={value}
                className="flex min-h-11 cursor-pointer items-start gap-2 py-1 text-sm"
              >
                <input
                  type="radio"
                  name={`${formId}-nature`}
                  value={value}
                  checked={nature === value}
                  onChange={() => setNature(value)}
                  className="mt-1"
                />
                <span>
                  <span className="font-medium">{MEASURE_BUDGET_EFFECT_NATURE_LABELS[value]}</span>
                  <span className="block text-xs text-muted-foreground">
                    {MEASURE_BUDGET_EFFECT_NATURE_DESCRIPTIONS[value]}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          {!isReference && (
            <div className="flex flex-wrap gap-4">
              <label className="flex flex-col gap-1 text-sm font-medium">
                Montant cité
                <select
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  className="min-h-11 rounded border border-border bg-background px-2 text-sm font-normal"
                >
                  <option value={NO_AMOUNT}>Aucun montant unique</option>
                  {choices.map((choice) => (
                    <option key={choice.euros} value={String(choice.euros)}>
                      {choice.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">
                Durée
                <select
                  value={period}
                  onChange={(event) => setPeriod(event.target.value as MeasureBudgetEffectPeriod)}
                  className="min-h-11 rounded border border-border bg-background px-2 text-sm font-normal"
                >
                  {PERIODS.map((value) => (
                    <option key={value} value={value}>
                      {MEASURE_BUDGET_EFFECT_PERIOD_LABELS[value]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={pending || nature === null}
              onClick={() =>
                nature !== null &&
                run(() =>
                  reviewBudgetEffectAction({
                    ...target,
                    nature,
                    amountEuros: isReference || amount === NO_AMOUNT ? null : Number(amount),
                    period: isReference ? "NON_PRECISEE" : period,
                  })
                )
              }
            >
              {item.effect?.status === "APPROVED" ? "Enregistrer" : "Valider"}
            </Button>
            {item.effect === null && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => run(() => proposeBudgetEffectAction(target))}
              >
                Proposer automatiquement
              </Button>
            )}
            {item.effect !== null && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => run(() => removeBudgetEffectAction(target))}
              >
                Retirer l’étiquette
              </Button>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}

export function BudgetEffectReviewList({ items }: { items: BudgetEffectQueueItem[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const selectable = items.filter((item) => item.effect?.status === "SUGGESTED");
  // Only the reviewer's own ticks are kept. A row they have not touched follows its suggestion:
  // checked when the two readings agree. Rows that arrive after a validation are therefore
  // pre-checked like the first ones.
  const [overrides, setOverrides] = useState<Map<string, boolean>>(() => new Map());
  const isSelected = (item: BudgetEffectQueueItem): boolean =>
    overrides.get(item.revisionId) ?? item.effect?.concordant === true;
  const chosen = selectable.filter(isSelected);

  function toggle(revisionId: string, checked: boolean): void {
    setOverrides((current) => new Map(current).set(revisionId, checked));
  }

  function approveSelection(): void {
    setMessage(null);
    startTransition(async () => {
      const result = await approveBudgetEffectBatchAction({
        suggestions: chosen.flatMap((item) =>
          item.effect ? [{ revisionId: item.revisionId, proposedAt: item.effect.proposedAt }] : []
        ),
      });
      if (!result.ok) {
        setMessage({ tone: "error", text: result.message });
        return;
      }
      setMessage({
        tone: "ok",
        text:
          result.skipped > 0
            ? `${result.approved} validées, ${result.skipped} laissées de côté car modifiées entre-temps.`
            : `${result.approved} validées.`,
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {message && (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={
            message.tone === "error"
              ? "rounded border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              : "rounded border border-border bg-muted p-3 text-sm"
          }
        >
          {message.text}
        </p>
      )}
      <ul className="space-y-4">
        {items.map((item) => {
          const inBatch = item.effect?.status === "SUGGESTED";
          return (
            // The key carries the recorded state: after a refresh the form restarts from what
            // was saved.
            <ReviewItem
              key={`${item.revisionId}:${item.effect?.status ?? "none"}:${item.effect?.nature ?? ""}`}
              item={item}
              selected={inBatch ? isSelected(item) : undefined}
              onToggle={inBatch ? (checked) => toggle(item.revisionId, checked) : undefined}
            />
          );
        })}
      </ul>
      {selectable.length > 0 && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-border bg-background py-3">
          <Button
            type="button"
            disabled={pending || chosen.length === 0}
            onClick={approveSelection}
          >
            {chosen.length > 1
              ? `Valider les ${chosen.length} propositions cochées`
              : "Valider la proposition cochée"}
          </Button>
          <p className="text-sm text-muted-foreground">
            Chaque étiquette cochée est publiée telle que proposée.
          </p>
        </div>
      )}
    </div>
  );
}
