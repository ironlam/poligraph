import Link from "next/link";
import type { VotePosition } from "@/types";

export interface IndividualVoter {
  id: string;
  slug: string;
  fullName: string;
  lastName: string;
  /** Current affiliation, which may differ from the one on the day of the vote. */
  affiliation: { text: string; title?: string } | null;
}

interface IndividualVotesProps {
  byPosition: Partial<Record<VotePosition, IndividualVoter[]>>;
}

/** A position with up to FOLD_ABOVE names shows them all; a longer one shows FOLD_VISIBLE first. */
export const FOLD_ABOVE = 12;
export const FOLD_VISIBLE = 8;

const COLUMNS: { position: VotePosition; label: string; color: string }[] = [
  { position: "POUR", label: "Pour", color: "var(--vote-pour)" },
  { position: "CONTRE", label: "Contre", color: "var(--vote-contre)" },
  { position: "ABSTENTION", label: "Abstention", color: "var(--vote-abstention)" },
  { position: "NON_VOTANT", label: "Non-votants", color: "var(--border)" },
];

function VoterItem({ voter }: { voter: IndividualVoter }) {
  return (
    <li>
      <Link
        href={`/politiques/${voter.slug}`}
        prefetch={false}
        className="flex min-h-11 flex-col justify-center rounded-md px-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="text-sm font-medium">{voter.fullName}</span>
        {voter.affiliation ? (
          <span className="text-xs text-muted-foreground" title={voter.affiliation.title}>
            {voter.affiliation.text}
          </span>
        ) : null}
      </Link>
    </li>
  );
}

function PositionColumn({
  label,
  color,
  voters,
}: {
  label: string;
  color: string;
  voters: IndividualVoter[];
}) {
  const folded = voters.length > FOLD_ABOVE;
  const visible = folded ? voters.slice(0, FOLD_VISIBLE) : voters;
  const rest = folded ? voters.slice(FOLD_VISIBLE) : [];
  return (
    <div className="flex flex-col gap-2">
      <h4
        className="flex justify-between border-b-[3px] pb-1.5 text-sm font-bold"
        style={{ borderColor: color }}
      >
        <span>{label}</span>
        <span className="tabular-nums">{voters.length}</span>
      </h4>
      {voters.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">Aucun vote enregistré</p>
      ) : (
        <>
          <ul className="flex flex-col">
            {visible.map((v) => (
              <VoterItem key={v.id} voter={v} />
            ))}
          </ul>
          {folded ? (
            // Native details: no script, and the browser's find-in-page opens it on a match.
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="group-open:hidden">Voir les {rest.length} autres</span>
                <span className="hidden group-open:inline">Masquer les {rest.length} autres</span>
              </summary>
              <ul className="flex flex-col">
                {rest.map((v) => (
                  <VoterItem key={v.id} voter={v} />
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </div>
  );
}

/** Names by position, sorted by last name, each linking to the deputy's page. */
export function IndividualVotes({ byPosition }: IndividualVotesProps) {
  const sorted = (position: VotePosition) =>
    [...(byPosition[position] ?? [])].sort((a, b) => a.lastName.localeCompare(b.lastName, "fr"));
  const [pour, contre, abstention, nonVotant] = COLUMNS.map((c) => ({
    ...c,
    voters: sorted(c.position),
  }));
  return (
    <div className="grid gap-6 md:grid-cols-3">
      <PositionColumn {...pour!} />
      <PositionColumn {...contre!} />
      <div className="flex flex-col gap-6">
        <PositionColumn {...abstention!} />
        <PositionColumn {...nonVotant!} />
      </div>
    </div>
  );
}
