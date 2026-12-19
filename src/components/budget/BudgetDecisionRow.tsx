import { ActionLink } from "@/components/ui/ActionLink";
import type { ReactNode } from "react";
import { VotingResultBadge } from "@/components/votes/VoteBadge";
import { CHAMBER_LABELS } from "@/config/labels";
import { ROUTES } from "@/config/routes";
import type { BudgetDecision } from "@/lib/data/budget";
import { budgetEtapeLabel, textRejectedByMotion } from "@/lib/budget/textes";
import { formatDate } from "@/lib/utils";

/**
 * One structuring vote of a budget text, written the same way on the budget page and on a
 * politician's votes: step, chamber, date, the chamber's result and its counts. `aside` holds what
 * the surrounding page adds (a person's position), so the row itself never changes.
 */
export function BudgetDecisionRow({
  decision,
  aside,
}: {
  decision: BudgetDecision;
  aside?: ReactNode;
}) {
  const rejected = textRejectedByMotion(decision);
  return (
    <li className="rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="font-semibold">{budgetEtapeLabel(decision)}</p>
          <p className="text-sm text-muted-foreground">
            {CHAMBER_LABELS[decision.chamber]}, {formatDate(decision.votingDate)}
          </p>
        </div>
        {aside ?? <VotingResultBadge result={decision.result} />}
      </div>
      <p className="mt-2 text-sm tabular-nums">
        {aside && (
          <>
            <VotingResultBadge result={decision.result} />{" "}
          </>
        )}
        {decision.votesFor.toLocaleString("fr-FR")} pour,{" "}
        {decision.votesAgainst.toLocaleString("fr-FR")} contre,{" "}
        {decision.votesAbstain.toLocaleString("fr-FR")}{" "}
        {decision.votesAbstain > 1 ? "abstentions" : "abstention"}
      </p>
      {rejected && (
        // The badge gives the result of the motion; this says what it did to the text.
        <p className="mt-2 text-sm">La motion est adoptée : {rejected}.</p>
      )}
      <p className="mt-2 text-xs text-muted-foreground first-letter:uppercase">{decision.title}</p>
      <ActionLink href={ROUTES.voteDetail(decision.slug)} className="mt-1">
        Le scrutin et le vote de chaque élu
      </ActionLink>
    </li>
  );
}
