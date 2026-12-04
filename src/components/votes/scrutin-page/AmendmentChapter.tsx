import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatArticleLabel } from "@/lib/data/amendment-format";
import type { ScrutinPrincipalAmendment } from "@/lib/data/scrutin-context";
import {
  AMENDMENT_FATE_LABELS,
  anAmendmentUrl,
  articleFateCounts,
  boundedDispositif,
  exposeExcerpt,
  parseSignatories,
} from "@/lib/votes/amendment-text";
import type { AmendmentStatus } from "@/generated/prisma";

interface AmendmentChapterProps {
  amendment: ScrutinPrincipalAmendment;
  /** Amendments of the same text and article, by recorded fate. Empty when not read. */
  articleStats: { status: AmendmentStatus; count: number }[];
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Neutral greys and the primary tone: an amendment's fate is not a vote position. */
const FATE_SWATCH: Record<AmendmentStatus, string> = {
  ADOPTE: "bg-primary",
  REJETE: "bg-muted-foreground/70",
  TOMBE: "bg-muted-foreground/40",
  RETIRE: "bg-muted-foreground/20",
  DEPOSE: "bg-border",
};

/**
 * « Ce que proposait l'amendement »: the dispositif and an excerpt of the exposé sommaire, quoted
 * as the AN published them (plain text, nothing corrected), who filed it, its recorded fate, and
 * how many amendments the same article drew.
 */
export function AmendmentChapter({ amendment, articleStats }: AmendmentChapterProps) {
  const dispositif = boundedDispositif(amendment.content);
  const expose = exposeExcerpt(amendment.summary);
  const signatories = parseSignatories(amendment.authorName);
  const sourceUrl = anAmendmentUrl(amendment.legislature, amendment.externalId);
  const articleLabel = amendment.article ? formatArticleLabel(amendment.article) : null;
  const stats = articleFateCounts(articleStats);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <article aria-labelledby="sc-amendement" className="rounded-xl border bg-card p-4 sm:p-6">
        <h3 id="sc-amendement" className="font-display text-lg font-bold">
          Amendement n° {amendment.number}
          {articleLabel ? (
            <span className="font-normal text-muted-foreground"> · {articleLabel}</span>
          ) : null}
        </h3>

        {dispositif.paragraphs.length > 0 ? (
          <figure className="mt-4">
            <figcaption className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Dispositif
            </figcaption>
            <blockquote className="space-y-2 border-l-4 border-primary/60 pl-4 text-[0.95rem] leading-relaxed">
              {dispositif.paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </blockquote>
            <p className="mt-2 text-xs text-muted-foreground">
              Tel que publié par l&apos;Assemblée nationale.
              {dispositif.truncated
                ? dispositif.hasTable
                  ? " La suite comporte un tableau, à lire sur le site de l'Assemblée nationale."
                  : " La suite est à lire sur le site de l'Assemblée nationale."
                : null}
            </p>
          </figure>
        ) : null}

        {expose ? (
          <figure className="mt-6">
            <figcaption className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Exposé sommaire, extrait
            </figcaption>
            <blockquote className="border-l-4 border-border pl-4 text-[0.95rem] leading-relaxed">
              <p>
                {expose.text}
                {expose.truncated ? " […]" : null}
              </p>
            </blockquote>
            <p className="mt-2 text-xs text-muted-foreground">
              Rédigé par les auteurs de l&apos;amendement et cité sans modification.
            </p>
          </figure>
        ) : null}

        <div className="mt-6 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">
            Sort de l&apos;amendement :{" "}
            <span className="inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold">
              {AMENDMENT_FATE_LABELS[amendment.status]}
            </span>
          </p>
          {sourceUrl ? (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Lire l&apos;amendement complet
              <span className="sr-only">
                {" "}
                sur le site de l&apos;Assemblée nationale (nouvel onglet)
              </span>
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
            </a>
          ) : null}
        </div>
      </article>

      <aside className="flex flex-col gap-4">
        {signatories ? (
          <section aria-labelledby="sc-auteurs" className="rounded-xl border bg-card p-4">
            <h3
              id="sc-auteurs"
              className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            >
              Qui l&apos;a déposé
            </h3>
            <p className="mt-2 font-semibold">{signatories.first}</p>
            {signatories.cosignatories > 0 || signatories.groupMembers ? (
              <p className="mt-1 text-sm text-muted-foreground">
                Avec{" "}
                {[
                  signatories.cosignatories > 0
                    ? plural(signatories.cosignatories, "cosignataire", "cosignataires")
                    : null,
                  signatories.groupMembers,
                ]
                  .filter(Boolean)
                  .join(" et ")}
              </p>
            ) : null}
          </section>
        ) : null}

        {stats.total > 1 && articleLabel ? (
          <section aria-labelledby="sc-article-chiffres" className="rounded-xl border bg-card p-4">
            <h3
              id="sc-article-chiffres"
              className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            >
              L&apos;article en chiffres
            </h3>
            <p className="mt-2 text-sm">
              <span className="font-display text-2xl font-extrabold">{stats.total}</span>{" "}
              amendements déposés sur le même article de ce texte
            </p>
            <div
              role="img"
              aria-label={stats.ariaLabel}
              className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-muted"
            >
              {stats.counts.map((c) => (
                <span
                  key={c.status}
                  className={cn("h-full", FATE_SWATCH[c.status])}
                  style={{ width: `${(c.count / stats.total) * 100}%` }}
                />
              ))}
            </div>
            <ul aria-hidden="true" className="mt-3 space-y-1 text-sm">
              {stats.counts.map((c) => (
                <li key={c.status} className="flex items-center gap-2">
                  <span className={cn("h-3 w-3 shrink-0 rounded-sm", FATE_SWATCH[c.status])} />
                  <span className="flex-1">{c.label}</span>
                  <span className="font-semibold tabular-nums">{c.count}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">
              La plupart des amendements sont votés à main levée : seuls quelques-uns donnent lieu à
              un scrutin public comme celui-ci. « Sans sort enregistré » signifie qu&apos;aucun sort
              ne figure dans les données de l&apos;Assemblée nationale.
            </p>
          </section>
        ) : null}
      </aside>
    </div>
  );
}
