import Link from "next/link";
import { ActionLink } from "@/components/ui/ActionLink";
import { VotePositionBadge } from "@/components/votes";
import { formatDate } from "@/lib/utils";
import type { PoliticianVotingStats } from "@/types/vote-stats";
import type { ParliamentaryChamber } from "@/lib/votes/parliamentary-overview";
import type { ChamberParticipationBenchmark, KeyTextVote } from "@/types/parliamentary-overview";

/** Anchor of the votes section of /methodologie. */
export const VOTES_METHODOLOGY_HREF = "/methodologie#votes-et-participation";

export interface ParliamentaryOverviewProps {
  slug: string;
  chamber: ParliamentaryChamber;
  /** First day of the current mandate: every figure of the block starts there. */
  mandateStart: Date;
  stats: PoliticianVotingStats;
  dissidence: { count: number | null; total: number | null } | null;
  benchmark: ChamberParticipationBenchmark | null;
  keyTexts: KeyTextVote[];
  isChamberPresident: boolean;
}

const count = (n: number) => n.toLocaleString("fr-FR");
const plural = (n: number, one: string, many: string) => (n > 1 ? many : one);

/**
 * Votes of a sitting parliamentarian, served in the page's HTML above the tabs: participation
 * beside the chamber benchmark, the vote count and the key texts. One count is shown, the votes
 * recorded since the start of the current mandate, the same figure as the votes tab and the
 * summary. Every notice fits on one line and the detail sits on /methodologie.
 */
export function ParliamentaryOverview({
  slug,
  chamber,
  mandateStart,
  stats,
  dissidence,
  benchmark,
  keyTexts,
  isChamberPresident,
}: ParliamentaryOverviewProps) {
  const chamberLabel = chamber === "AN" ? "l'Assemblée" : "le Sénat";
  const since = formatDate(mandateStart);
  const expressed = stats.pour + stats.contre + stats.abstention;
  const rate =
    !isChamberPresident &&
    stats.participationStatus === "AVAILABLE" &&
    stats.participationRate !== null &&
    stats.eligibleScrutins !== null
      ? stats.participationRate
      : null;
  const dissidenceCount = dissidence?.count ?? null;
  const votesHref = `/politiques/${slug}/votes`;

  // A sitting deputy with no recorded vote still has a rate to show: 0 %, next to the average.
  if (stats.total === 0 && keyTexts.length === 0 && rate === null) return null;

  return (
    <section aria-labelledby="votes-en-bref-title" className="mb-8">
      <h2 id="votes-en-bref-title" className="sr-only">
        Votes au Parlement
      </h2>
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5">
          <h3 className="font-display text-lg font-bold">
            {rate !== null ? "Participation aux scrutins publics" : "Votes enregistrés"}
          </h3>

          {rate !== null ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-display text-4xl font-extrabold tabular-nums text-primary">
                  {rate} %
                </span>
                {benchmark && (
                  <span className="text-sm text-muted-foreground">
                    moyenne de {chamberLabel} : {benchmark.average} %
                  </span>
                )}
              </p>
              <div
                className="relative h-2.5 rounded-full bg-muted"
                role="img"
                aria-label={
                  benchmark
                    ? `Participation ${rate} %, moyenne de ${chamberLabel} ${benchmark.average} %`
                    : `Participation ${rate} %`
                }
              >
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.min(rate, 100)}%` }}
                />
                {benchmark && (
                  <div
                    aria-hidden="true"
                    className="absolute -top-1 h-[18px] w-0.5 bg-foreground"
                    style={{ left: `${Math.min(benchmark.average, 100)}%` }}
                  />
                )}
              </div>
              <p className="text-xs leading-snug text-muted-foreground">
                Position exprimée sur {count(expressed)} des {count(stats.eligibleScrutins ?? 0)}{" "}
                scrutins publics depuis le {since}. Les votes à main levée ne sont pas enregistrés.{" "}
                <Link href={VOTES_METHODOLOGY_HREF} prefetch={false} className="link-inline">
                  Méthode
                </Link>
              </p>
            </>
          ) : (
            <p className="text-xs leading-snug text-muted-foreground">
              {isChamberPresident
                ? "La présidence de la chambre ne prend pas part aux votes : aucun taux n'est affiché. "
                : chamber === "SENAT"
                  ? "Le Sénat ne publie pas de donnée fiable sur la présence individuelle : aucun taux n'est calculé. "
                  : "Le périmètre du mandat ne permet pas de calculer un taux de participation. "}
              <Link href={VOTES_METHODOLOGY_HREF} prefetch={false} className="link-inline">
                Méthode
              </Link>
            </p>
          )}

          <p className="text-sm">
            <strong className="tabular-nums">{count(stats.total)}</strong>{" "}
            {plural(stats.total, "vote enregistré", "votes enregistrés")} depuis le {since}
            {dissidenceCount !== null && (
              <>
                {" · "}
                <strong className="tabular-nums">{count(dissidenceCount)}</strong> contre la
                position majoritaire de son groupe
              </>
            )}
          </p>
        </div>

        {keyTexts.length > 0 && <KeyTextsCard keyTexts={keyTexts} votesHref={votesHref} />}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Source : {chamber === "AN" ? "Assemblée nationale" : "Sénat"}, données ouvertes.
        {keyTexts.length > 0 &&
          " Grands textes : vote sur l'ensemble des textes marqués comme importants, dernière lecture."}
      </p>
    </section>
  );
}

/** The person's votes on the key texts, with a link to every vote. Shared by the profile and the votes page. */
export function KeyTextsCard({
  keyTexts,
  votesHref,
}: {
  keyTexts: KeyTextVote[];
  /** Absent on the votes page itself. */
  votesHref?: string;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-4 sm:p-5">
      <h3 className="font-display text-lg font-bold">Ses votes sur les grands textes</h3>
      <ul className="divide-y">
        {keyTexts.map((text) => (
          <li key={text.scrutinId} className="flex items-start justify-between gap-3 py-2">
            <div className="min-w-0">
              <Link
                href={`/parlement/votes/${text.scrutinPath}`}
                prefetch={false}
                className="text-sm font-medium leading-snug hover:underline"
              >
                {text.title}
              </Link>
              <p className="text-xs text-muted-foreground">
                {formatDate(text.votingDate)}
                {text.agreement === "SAME" && " · comme son groupe"}
                {text.agreement === "DIFFERENT" && " · autrement que son groupe"}
              </p>
            </div>
            {text.position ? (
              <VotePositionBadge position={text.position} size="sm" />
            ) : (
              <span className="shrink-0 text-xs text-muted-foreground">Pas de vote enregistré</span>
            )}
          </li>
        ))}
      </ul>
      {votesHref && <ActionLink href={votesHref}>Tous ses votes</ActionLink>}
    </div>
  );
}
