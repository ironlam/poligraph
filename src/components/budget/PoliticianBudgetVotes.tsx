import Link from "next/link";
import { VotePositionBadge } from "@/components/votes/VoteBadge";
import { Badge } from "@/components/ui/badge";
import { ROUTES } from "@/config/routes";
import type { PoliticianBudgetVote } from "@/lib/data/budget";
import { BUDGET_TEXTE_LABELS } from "@/lib/budget/textes";
import { BudgetDecisionRow } from "./BudgetDecisionRow";

/**
 * A person's recorded position on each structuring vote of the year's budget taken in their
 * chamber while they sat there. Renders nothing when no such vote exists. Positions only: no rate,
 * no tally, no comparison with what the person said elsewhere.
 */
export function PoliticianBudgetVotes({
  fullName,
  year,
  votes,
}: {
  fullName: string;
  year: number;
  votes: PoliticianBudgetVote[];
}) {
  if (votes.length === 0) return null;
  const textes = [...new Set(votes.map((v) => v.decision.texte))];

  return (
    <section aria-labelledby="votes-budget" className="mb-8 rounded-lg border bg-muted/30 p-4">
      <h2 id="votes-budget" className="text-lg font-display font-bold">
        Ses votes sur le budget {year}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground max-w-3xl">
        Les votes sur les parties, sur l&apos;ensemble et sur les motions de procédure des deux
        textes budgétaires, dans la chambre où siège {fullName}. Les votes sur les amendements et
        les articles figurent dans la liste plus bas.
      </p>
      {textes.map((texte) => (
        <div key={texte} className="mt-4">
          <h3 className="text-sm font-semibold mb-2">
            {BUDGET_TEXTE_LABELS[texte]} {year}
          </h3>
          <ol className="grid gap-3 md:grid-cols-2">
            {votes
              .filter((v) => v.decision.texte === texte)
              .map(({ decision, position }) => (
                <BudgetDecisionRow
                  key={decision.id}
                  decision={decision}
                  aside={
                    <p className="flex items-center gap-2 text-sm">
                      <span className="text-muted-foreground">Son vote</span>
                      {position ? (
                        <VotePositionBadge position={position} />
                      ) : (
                        <Badge variant="outline">Pas de vote enregistré</Badge>
                      )}
                    </p>
                  }
                />
              ))}
          </ol>
        </div>
      ))}
      <Link
        href={ROUTES.budgetEtDette}
        prefetch={false}
        className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
      >
        Comprendre le budget {year} et la dette publique
      </Link>
    </section>
  );
}
