import Link from "next/link";
import { Users } from "lucide-react";
import { ActionLink } from "@/components/ui/ActionLink";
import { Badge } from "@/components/ui/badge";
import { ChapterHeading } from "@/components/ui/ChapterHeading";
import { VotePositionBadge } from "@/components/votes/VoteBadge";
import { CHAMBER_LABELS } from "@/config/labels";
import type { BudgetCandidate } from "@/lib/data/budget-candidates";
import { BUDGET_TEXTE_LABELS, budgetEtapeLabel } from "@/lib/budget/textes";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { themeToSlug } from "@/lib/theme-utils";
import { formatDate } from "@/lib/utils";

const NAME_LINK_CLASS =
  "inline-flex min-h-11 items-center font-display text-base font-bold text-link underline decoration-link/40 decoration-2 underline-offset-4 hover:decoration-link focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function fichePath(slug: string): string {
  return `/elections/${PRESIDENTIELLE_2027_SLUG}/candidats/${slug}`;
}

function measureLabel(n: number): string {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? "mesures publiées" : "mesure publiée"}`;
}

/**
 * The declared presidential candidacies on the budget page: the recorded votes of those who sat in
 * a chamber, then the number of published measures each one carries on the subject. Same template
 * and surname order for everyone, the two facts kept in two lists: nothing here sets a vote against
 * a measure, and no absence is stated for a candidate who holds no seat.
 */
export function BudgetCandidates({
  year,
  candidates,
}: {
  year: number;
  candidates: BudgetCandidate[];
}) {
  const voters = candidates.filter((c) => c.votes.length > 0);
  const withMeasures = candidates.filter((c) => c.measureCount > 0);
  if (voters.length === 0 && withMeasures.length === 0) return null;

  const themeHref = `/elections/${PRESIDENTIELLE_2027_SLUG}/themes/${themeToSlug("ECONOMIE_BUDGET")}`;

  return (
    <section id="candidats" aria-labelledby="candidats-titre" className="mt-10 scroll-mt-32">
      <ChapterHeading
        icon={Users}
        id="candidats-titre"
        title={`Présidentielle 2027 : les candidats et le budget ${year}`}
      />
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Deux faits pour chaque candidature déclarée, dans l&apos;ordre alphabétique : le vote
        enregistré par sa chambre quand la personne siège au Parlement, et les mesures de son
        programme classées dans le sujet « Économie et budget ». Poligraph ne rapproche pas les deux
        et ne calcule aucun score.
      </p>

      {voters.length > 0 && (
        <>
          <h3 className="mt-5 font-display text-lg font-bold">
            Ce qu&apos;ont voté les candidats qui siègent au Parlement
          </h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Les votes sur les parties, sur l&apos;ensemble et sur les motions de procédure, dans la
            chambre où siège chaque candidat. Un candidat sans mandat de député ou de sénateur
            n&apos;a pas pris part à ces votes.
          </p>
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {voters.map((c) => (
              <li key={c.candidacyId} className="rounded-lg border bg-card p-4">
                <p className="flex flex-wrap items-center gap-x-2">
                  <Link
                    href={`${fichePath(c.slug)}#votes-budget`}
                    prefetch={false}
                    className={NAME_LINK_CLASS}
                  >
                    {c.name}
                  </Link>
                  {c.partyLabel && (
                    <span className="text-sm text-muted-foreground">{c.partyLabel}</span>
                  )}
                </p>
                <ul className="mt-1 divide-y divide-border text-sm">
                  {c.votes.map(({ decision, position }) => (
                    <li
                      key={decision.id}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2"
                    >
                      <span className="min-w-0">
                        {BUDGET_TEXTE_LABELS[decision.texte]},{" "}
                        {budgetEtapeLabel(decision).toLowerCase()}
                        <span className="block text-xs text-muted-foreground">
                          {CHAMBER_LABELS[decision.chamber]}, {formatDate(decision.votingDate)}
                        </span>
                      </span>
                      {position ? (
                        <VotePositionBadge position={position} />
                      ) : (
                        <Badge variant="outline">Pas de vote enregistré</Badge>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}

      {withMeasures.length > 0 && (
        <>
          <h3 className="mt-6 font-display text-lg font-bold">
            Leurs mesures sur l&apos;économie et le budget
          </h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Le nombre de mesures que Poligraph a publiées à ce jour pour chaque candidature, avec
            leur source. Il ne dit rien de l&apos;ampleur ni de la qualité d&apos;un programme.
          </p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {withMeasures.map((c) => (
              <li key={c.candidacyId}>
                <Link
                  href={fichePath(c.slug)}
                  prefetch={false}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-sm hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="min-w-0 font-semibold text-link underline decoration-link/40 underline-offset-4">
                    {c.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {measureLabel(c.measureCount)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <ActionLink href={themeHref} className="mt-2">
            Comparer les mesures des candidats sur l&apos;économie et le budget
          </ActionLink>
        </>
      )}
    </section>
  );
}
