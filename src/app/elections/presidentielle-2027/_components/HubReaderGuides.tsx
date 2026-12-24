import { ActionLink } from "@/components/ui/ActionLink";
import Link from "next/link";
import type { HubMeasureContext } from "@/lib/data/hub";
import {
  presidentialReaderGuidePath,
  presidentialReaderGuidesPath,
} from "@/lib/presidentielle/reader-guide-paths";

/**
 * Chips on a phone, one row of cards with their coverage from `lg` up. The coverage line is in the
 * HTML at every width, only hidden on a phone where six chips fit in two or three rows.
 */
export function HubReaderGuides({ guides }: { guides: HubMeasureContext["featuredReaderGuides"] }) {
  if (guides.length === 0) return null;
  return (
    <section aria-labelledby="hub-reader-guides" className="space-y-3">
      <h2 id="hub-reader-guides" className="font-display text-xl font-bold md:text-2xl">
        Comprendre les termes des programmes
      </h2>
      <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground max-sm:sr-only">
        Définitions sourcées des sigles et dispositifs techniques présents dans les mesures
        publiées.
      </p>
      <ul className="flex flex-wrap gap-2 sm:grid sm:grid-cols-3 lg:grid-cols-6">
        {guides.map((guide) => (
          <li key={guide.slug}>
            <Link
              href={presidentialReaderGuidePath(guide.slug)}
              className="flex h-full min-h-11 flex-col justify-center rounded-xl border border-border bg-card px-3.5 py-2 hover:border-primary/60 hover:bg-accent/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="text-sm font-bold leading-snug text-primary">{guide.label}</span>
              <span className="mt-0.5 hidden text-xs text-muted-foreground sm:block">
                {guide.measureCount} {guide.measureCount === 1 ? "mesure" : "mesures"} ·{" "}
                {guide.candidateCount} {guide.candidateCount === 1 ? "candidat" : "candidats"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <ActionLink href={presidentialReaderGuidesPath()}>Voir tout le glossaire</ActionLink>
    </section>
  );
}
