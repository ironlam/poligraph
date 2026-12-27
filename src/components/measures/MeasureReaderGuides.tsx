import { BookMarked, ExternalLink } from "lucide-react";
import { TrackedLink } from "@/components/analytics/TrackedLink";
import { ViewTracker } from "@/components/analytics/ViewTracker";
import { ActionLink } from "@/components/ui/ActionLink";
import { ChapterHeading } from "@/components/ui/ChapterHeading";
import type { PublicPresidentialMeasureDetail } from "@/lib/data/presidential-measure-detail";
import {
  presidentialReaderGuidePath,
  presidentialReaderGuidesPath,
} from "@/lib/presidentielle/reader-guide-paths";
import { formatDate } from "@/lib/utils";

// Past two cards, the definitions would push the sources too far down a mobile screen.
const VISIBLE_GUIDES = 2;

type ReaderGuide = PublicPresidentialMeasureDetail["readerGuides"][number];

function ReaderGuideCard({ guide }: { guide: ReaderGuide }) {
  return (
    <article className="rounded-2xl border border-border bg-teinte p-5">
      <h3 className="font-display text-lg font-bold">
        <TrackedLink
          href={presidentialReaderGuidePath(guide.slug)}
          event="reader_guide_click"
          eventData={{ placement: "fiche-mesure", guide: guide.slug }}
          className="inline-flex min-h-11 items-center link-inline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {guide.label}
        </TrackedLink>
      </h3>
      <p className="mt-2 leading-relaxed text-foreground">{guide.definition}</p>
      <a
        href={guide.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Consulter la source ${guide.sourceLabel} publiée par ${guide.sourcePublisher}, lien externe`}
        className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        Source : {guide.sourcePublisher}, vérifiée le {formatDate(guide.reviewedAt)}
        <ExternalLink aria-hidden="true" className="h-4 w-4" />
      </a>
    </article>
  );
}

/** Sourced definitions of the technical terms a measure uses. They never assess the measure. */
export function MeasureReaderGuides({ guides }: { guides: ReaderGuide[] }) {
  if (guides.length === 0) return null;
  const visible = guides.slice(0, VISIBLE_GUIDES);
  const folded = guides.slice(VISIBLE_GUIDES);

  return (
    <section aria-labelledby="reader-guides-title" className="py-6">
      <ViewTracker event="reader_guides_view" placement="fiche-mesure">
        <ChapterHeading
          icon={BookMarked}
          id="reader-guides-title"
          title="Repères pour comprendre"
          className="mt-0"
        />
        <p className="mt-2 max-w-[72ch] text-sm leading-relaxed text-muted-foreground">
          Des définitions factuelles pour comprendre les dispositifs cités, sans évaluer la mesure.
        </p>
      </ViewTracker>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {visible.map((guide) => (
          <ReaderGuideCard key={guide.slug} guide={guide} />
        ))}
      </div>
      {folded.length > 0 && (
        <details className="mt-4">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center font-bold text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
            {folded.length === 1
              ? "Afficher 1 autre repère"
              : `Afficher ${folded.length} autres repères`}
          </summary>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {folded.map((guide) => (
              <ReaderGuideCard key={guide.slug} guide={guide} />
            ))}
          </div>
        </details>
      )}
      <ActionLink href={presidentialReaderGuidesPath()} className="mt-4">
        Consulter tous les repères de la présidentielle 2027
      </ActionLink>
    </section>
  );
}
