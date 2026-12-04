import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ExternalLink } from "lucide-react";
import { MeasureBadge } from "@/components/measures/MeasureBadge";
import { MEASURE_SOURCE_KIND_LABELS } from "@/config/labels";
import type {
  PresidentialComparisonCandidate,
  PresidentialComparisonMeasure,
} from "@/lib/data/presidential-comparison";
import { formatDate } from "@/lib/utils";
import { PresidentialSubtopicLink } from "./PresidentialSubtopicLink";

const LINK_CLASS =
  "inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-primary hover:underline";

/** « Programme de candidature, 12 mars 2026 », or the bare word when the kind is unknown. */
function sourceLabel(measure: PresidentialComparisonMeasure): string {
  if (measure.sourceKind === null) return "Source";
  const kind = MEASURE_SOURCE_KIND_LABELS[measure.sourceKind];
  if (measure.sourcePublishedAt === null) return kind;
  return `${kind}, ${formatDate(measure.sourcePublishedAt)}`;
}

function ComparisonMeasure({
  measure,
  candidateName,
  showSubtopics,
}: {
  measure: PresidentialComparisonMeasure;
  candidateName: string;
  showSubtopics: boolean;
}) {
  const source = sourceLabel(measure);
  return (
    <li className="p-4 md:p-5">
      <p className="text-sm leading-relaxed">{measure.text}</p>
      {measure.qualifications.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {measure.qualifications.map((qualification) => (
            <MeasureBadge key={qualification.id} tier="qualification">
              {qualification.label}
            </MeasureBadge>
          ))}
        </div>
      )}
      {showSubtopics && measure.subtopics.length > 0 && (
        <ul aria-label="Sous-thèmes" className="mt-3 flex flex-wrap gap-1.5">
          {measure.subtopics.map((subtopic) => (
            <li key={subtopic.slug}>
              <PresidentialSubtopicLink slug={subtopic.slug} label={subtopic.label} />
            </li>
          ))}
        </ul>
      )}
      {measure.withdrawal !== null && (
        <p className="mt-3 text-xs text-muted-foreground-strong">
          Mesure retirée le {formatDate(measure.withdrawal.withdrawnAt)}
          {measure.withdrawal.sourceUrl !== null && (
            <>
              {" · "}
              <a
                href={measure.withdrawal.sourceUrl}
                target="_blank"
                rel="nofollow noopener noreferrer"
                aria-label={`Consulter la source du retrait de la mesure de ${candidateName}, lien externe`}
                className="font-bold text-primary underline"
              >
                {measure.withdrawal.sourceLabel ?? "Source du retrait"}
              </a>
            </>
          )}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-x-4">
        <Link
          href={`/elections/presidentielle-2027/mesures/${measure.slug}`}
          prefetch={false}
          className={LINK_CLASS}
        >
          Voir la mesure
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
        {measure.sourceUrl && (
          <a
            href={measure.sourceUrl}
            target="_blank"
            rel="nofollow noopener noreferrer"
            aria-label={`${source}, source de la mesure de ${candidateName}, lien externe`}
            className={LINK_CLASS}
          >
            {source}
            <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" />
          </a>
        )}
      </div>
    </li>
  );
}

/**
 * One candidacy in a comparison. The caller says what the column is scoped to, so the summary
 * line and the absence sentence name the same thing as the heading above the grid.
 */
export function ComparisonColumn({
  candidate,
  summary,
  emptyScope,
  showSubtopics,
  footer,
}: {
  candidate: PresidentialComparisonCandidate;
  summary: string;
  emptyScope: string;
  showSubtopics: boolean;
  footer?: ReactNode;
}) {
  return (
    <article className="overflow-hidden rounded-2xl border bg-card">
      <div className="border-b border-border p-4 md:p-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-1 h-10 w-1.5 shrink-0 rounded-full bg-primary"
            style={candidate.accentColor ? { backgroundColor: candidate.accentColor } : undefined}
          />
          <div>
            <h3 className="font-display text-xl font-extrabold">{candidate.name}</h3>
            {candidate.partyLabel && (
              <p className="text-sm text-muted-foreground-strong">{candidate.partyLabel}</p>
            )}
            <p className="mt-1 text-xs text-muted-foreground-strong">{summary}</p>
          </div>
        </div>
      </div>

      {candidate.measures.length === 0 ? (
        <p className="p-4 text-sm leading-relaxed text-muted-foreground-strong md:p-5">
          Poligraph n&apos;a pas encore trouvé ou traité de mesure publiée sur {emptyScope} pour
          cette candidature.
        </p>
      ) : (
        <>
          <ol className="divide-y divide-border">
            {candidate.measures.map((measure) => (
              <ComparisonMeasure
                key={measure.id}
                measure={measure}
                candidateName={candidate.name}
                showSubtopics={showSubtopics}
              />
            ))}
          </ol>
          {footer}
        </>
      )}
    </article>
  );
}
