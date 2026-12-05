import { BookOpenText } from "lucide-react";
import { ChapterHeading } from "@/components/ui/ChapterHeading";
import { getExplainedShowcase } from "@/lib/data/scrutins";
import { VoteCard } from "@/components/votes";
import { Fold } from "@/components/ui/Fold";
import { EXPLAINED_LISTING_SHOWCASE_COUNT, EXPLAINED_LISTING_VISIBLE_COUNT } from "@/config/votes";

interface ExplainedVotesModuleProps {
  count?: number;
  maxPerDossier?: number;
}

export async function ExplainedVotesModule({
  count = EXPLAINED_LISTING_SHOWCASE_COUNT,
  maxPerDossier = 2,
}: ExplainedVotesModuleProps) {
  const votes = await getExplainedShowcase({ count, maxPerDossier });
  if (votes.length === 0) return null;
  const folded = votes.slice(EXPLAINED_LISTING_VISIBLE_COUNT);

  return (
    <section className="mb-8" aria-labelledby="votes-expliques-heading">
      <ChapterHeading
        icon={BookOpenText}
        id="votes-expliques-heading"
        title="Votes expliqués"
        className="mt-0"
      />
      <p className="text-sm text-muted-foreground mb-3">
        Des votes récents, avec un titre réécrit pour dire simplement de quoi il s&apos;agit.
      </p>
      <ExplainedVoteGrid votes={votes.slice(0, EXPLAINED_LISTING_VISIBLE_COUNT)} />
      {folded.length > 0 && (
        // Folded, but in the served HTML: the full list of votes starts sooner on a phone.
        <Fold
          className="mt-2"
          summary={
            folded.length === 1
              ? "Afficher le vote expliqué suivant"
              : `Afficher les ${folded.length} autres votes expliqués`
          }
        >
          <div className="mt-2">
            <ExplainedVoteGrid votes={folded} />
          </div>
        </Fold>
      )}
    </section>
  );
}

type ExplainedVote = Awaited<ReturnType<typeof getExplainedShowcase>>[number];

function ExplainedVoteGrid({ votes }: { votes: ExplainedVote[] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {votes.map((s) => (
        <VoteCard
          key={s.id}
          id={s.id}
          externalId={s.externalId}
          slug={s.slug}
          title={s.title}
          votingDate={s.votingDate}
          legislature={s.legislature}
          chamber={s.chamber}
          votesFor={s.votesFor}
          votesAgainst={s.votesAgainst}
          votesAbstain={s.votesAbstain}
          result={s.result}
          theme={s.theme}
          type={s.type}
          dossier={s.dossierLegislatif}
          policy={s.policyTitle}
        />
      ))}
    </div>
  );
}
