import { ActionLink } from "@/components/ui/ActionLink";
import { ROUTES } from "@/config/routes";
import {
  BUDGET_TEXTE_LABELS,
  budgetEtapeExplanation,
  budgetEtapeLabel,
  type BudgetScrutinKind,
} from "@/lib/budget/textes";
import { cn } from "@/lib/utils";

/**
 * Shown on the page of a structuring vote of the year's budget: which text and which step the vote
 * belongs to, what such a step decides in the procedure, and the way to the page that lists the
 * other steps. The wording comes from the procedure, never from this vote: it says nothing of what
 * the vote changed, nor of why anyone voted as they did.
 */
export function BudgetCallout({
  kind,
  className,
}: {
  kind: BudgetScrutinKind;
  className?: string;
}) {
  return (
    <aside
      aria-label={`Ce vote dans le budget ${kind.year}`}
      className={cn("rounded-lg border bg-muted/40 p-4 text-sm", className)}
    >
      <p className="font-semibold">
        {BUDGET_TEXTE_LABELS[kind.texte]} {kind.year}, {budgetEtapeLabel(kind).toLowerCase()}
      </p>
      <p className="mt-1 text-muted-foreground">{budgetEtapeExplanation(kind)}</p>
      <ActionLink href={ROUTES.budgetEtDette} className="mt-2">
        Toutes les étapes du budget {kind.year} et les chiffres de la dette
      </ActionLink>
    </aside>
  );
}
