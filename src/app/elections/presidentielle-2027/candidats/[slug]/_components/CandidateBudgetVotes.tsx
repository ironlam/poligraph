import { PoliticianBudgetVotes } from "@/components/budget/PoliticianBudgetVotes";
import { BUDGET_YEAR } from "@/lib/budget/textes";
import { getPoliticianBudgetVotes } from "@/lib/data/budget";

/**
 * The candidate's recorded positions on the structuring votes of the year's budget, the same block
 * as on their votes page and under the same rule for everyone: shown when the person sat in a
 * chamber during those votes. A failed read hides the block, the fiche stands without it.
 */
export async function CandidateBudgetVotes({
  politicianId,
  slug,
  fullName,
}: {
  politicianId: string;
  slug: string;
  fullName: string;
}) {
  const votes = await getPoliticianBudgetVotes(politicianId, BUDGET_YEAR).catch(() => []);
  return (
    <PoliticianBudgetVotes
      fullName={fullName}
      year={BUDGET_YEAR}
      votes={votes}
      allVotesHref={`/politiques/${slug}/votes`}
      className="rounded-xl border bg-card p-4 md:p-6"
    />
  );
}
