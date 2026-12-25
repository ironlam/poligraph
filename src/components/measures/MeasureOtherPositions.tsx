import Link from "next/link";
import { ArrowLeftRight, ExternalLink, PlayCircle } from "lucide-react";
import { ChapterHeading } from "@/components/ui/ChapterHeading";
import { MEASURE_ATTRIBUTION_LABELS, MEASURE_SOURCE_KIND_LABELS } from "@/config/labels";
import type { MeasureOtherPosition } from "@/lib/data/measure-other-positions";
import { measureSourceLink } from "@/lib/measures/source-link";
import { formatDate } from "@/lib/utils";

/**
 * Another published measure of the same candidate on the same subject. The block states dates,
 * origins and sources, and nothing else: it never says « contradiction » nor which one prevails.
 */
export function MeasureOtherPositions({
  candidateName,
  measureDate,
  electionSlug,
  positions,
}: {
  candidateName: string;
  /** Date of the wording shown on this page, so the reader can place the other one. */
  measureDate: Date;
  electionSlug: string;
  positions: MeasureOtherPosition[];
}) {
  if (positions.length === 0) return null;
  const several = positions.length > 1;
  const checkedAt = new Date(Math.max(...positions.map((p) => p.checkedAt.getTime())));

  return (
    <section aria-labelledby="other-positions-title" className="py-6">
      <ChapterHeading
        icon={ArrowLeftRight}
        id="other-positions-title"
        title={several ? "Autres positions sur ce sujet" : "Autre position sur ce sujet"}
        className="mt-0"
      />
      <p className="mt-3 max-w-[72ch] leading-relaxed text-pretty">
        {candidateName} porte aussi{" "}
        {several
          ? `${positions.length} autres mesures publiées sur ce sujet`
          : "une autre mesure publiée sur ce sujet"}
        . Celle de cette page date du {formatDate(measureDate)}.
      </p>
      <ul className="mt-3 space-y-3">
        {positions.map((position) => {
          const link = measureSourceLink(position.source);
          const kindLabel = MEASURE_SOURCE_KIND_LABELS[position.source.sourceKind];
          const documentLabel = position.programLabel ?? kindLabel;
          return (
            <li
              key={position.slug}
              className="rounded-2xl border border-border bg-card px-4 pb-2 pt-4 sm:px-5 sm:pt-5"
            >
              <p className="flex flex-wrap gap-x-2 gap-y-1 text-sm">
                <span className="font-bold">{formatDate(position.validFrom)}</span>
                <span aria-hidden="true">·</span>
                <span>{MEASURE_ATTRIBUTION_LABELS[position.attribution]}</span>
              </p>
              <Link
                href={`/elections/${electionSlug}/mesures/${position.slug}`}
                prefetch={false}
                className="mt-2 inline-block text-[1.0625rem] font-bold leading-snug link-inline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-lg"
              >
                {position.text}
              </Link>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 border-t border-border pt-1">
                <p className="flex min-h-11 flex-wrap items-center gap-2 text-sm text-muted-foreground-strong">
                  <span>
                    {documentLabel}
                    {position.source.page
                      ? `, ${/^\d/.test(position.source.page) ? "p. " : ""}${position.source.page}`
                      : ""}
                  </span>
                  {link.isVideo && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-xs font-bold">
                      <PlayCircle aria-hidden="true" className="h-3.5 w-3.5" />
                      Vidéo
                    </span>
                  )}
                </p>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${link.label} : source externe de l'autre mesure, ${documentLabel}`}
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-bold link-inline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                >
                  {link.label}
                  <ExternalLink aria-hidden="true" className="h-4 w-4" />
                </a>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground-strong">
        Rapprochement validé par la rédaction le {formatDate(checkedAt)}. Poligraph affiche les
        formulations publiées, sans dire laquelle l&apos;emporte.
      </p>
    </section>
  );
}
