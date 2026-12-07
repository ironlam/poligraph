import Link from "next/link";
import { Landmark } from "lucide-react";
import { ActionLink } from "@/components/ui/ActionLink";
import { ChapterHeading } from "@/components/ui/ChapterHeading";
import { Badge } from "@/components/ui/badge";
import { ROUTES } from "@/config/routes";
import type { CensureSummary } from "@/lib/data/motions-de-censure";
import { AN_VOTES_OPEN_DATA_URL, CENSURE_ARTICLE_LABELS } from "@/lib/votes/motions-de-censure";
import { formatDate } from "@/lib/utils";
import { resultLabel, votesForLabel } from "@/app/parlement/motions-de-censure/page-text";

/**
 * "Le 49.3 et la censure en chiffres": counts of the motions voted at the Assemblée nationale and
 * the latest ones, read from the base. Facts only: nothing here says what a coming vote will give.
 */
export function CensureFigures({ summary }: { summary: CensureSummary }) {
  if (summary.total === 0) return null;
  const figures = [
    {
      value: summary.total,
      label: `motions de censure votées${summary.since ? ` depuis ${summary.since}` : ""}`,
    },
    { value: summary.afterArticle493, label: "déposées après un 49.3" },
    { value: summary.adopted, label: summary.adopted > 1 ? "adoptées" : "adoptée" },
  ];
  return (
    <section aria-labelledby="censure-title" className="border-b border-border py-8">
      <ChapterHeading
        icon={Landmark}
        id="censure-title"
        title="Le 49.3 et la censure en chiffres"
        className="mt-0"
      />
      <dl className="mt-4 grid max-w-3xl gap-2 sm:grid-cols-3 sm:gap-3">
        {figures.map((figure) => (
          <div
            key={figure.label}
            className="flex flex-row-reverse items-baseline justify-end gap-3 rounded-xl border border-border bg-card px-4 py-2 sm:flex-col-reverse sm:items-start sm:gap-0 sm:p-4"
          >
            <dt className="text-sm leading-snug text-muted-foreground">{figure.label}</dt>
            <dd className="font-display text-3xl font-extrabold tabular-nums">
              {figure.value.toLocaleString("fr-FR")}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 max-w-[76ch] text-sm leading-relaxed text-muted-foreground">
        Une motion de censure est adoptée si elle réunit la majorité des membres de l&apos;Assemblée
        nationale. Seules les voix pour sont décomptées. Chiffres tirés des{" "}
        <a
          href={AN_VOTES_OPEN_DATA_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="py-3.5 underline underline-offset-2"
        >
          données ouvertes des scrutins de l&apos;Assemblée nationale (nouvel onglet)
        </a>
        .
      </p>

      <h3 className="mt-6 font-display text-lg font-bold">Les dernières motions votées</h3>
      <ol className="mt-2 max-w-3xl divide-y divide-border">
        {summary.recent.map((motion) => (
          <li key={motion.slug} className="py-2">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <Link
                href={ROUTES.voteDetail(motion.slug)}
                prefetch={false}
                className="link-inline inline-flex min-h-11 items-center font-semibold"
              >
                Motion du {formatDate(motion.votingDate)} : {votesForLabel(motion)}
              </Link>
              <Badge variant={motion.adopted ? "default" : "outline"}>
                {resultLabel(motion.adopted)}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {[
                motion.article ? CENSURE_ARTICLE_LABELS[motion.article] : null,
                motion.government?.name,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Visible links to the pages that hold the facts behind the term. */
export function GuideRelatedLinks({
  links,
}: {
  links: readonly { href: string; label: string }[];
}) {
  if (links.length === 0) return null;
  return (
    <nav aria-label="Pour aller plus loin" className="border-b border-border py-6">
      <h2 className="font-display text-lg font-bold">Pour aller plus loin</h2>
      <ul className="mt-1">
        {links.map((link) => (
          <li key={link.href}>
            <ActionLink href={link.href}>{link.label}</ActionLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
