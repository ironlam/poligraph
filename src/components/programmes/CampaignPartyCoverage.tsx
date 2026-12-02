import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import type {
  CampaignCoverage,
  CoverageItem,
  CoverageState,
} from "@/lib/programmes/campaign-coverage";
import { cn } from "@/lib/utils";

/** Visible before the "show more" disclosure: about one phone screen. */
const VISIBLE_COUNT = 8;

const STATE_LABELS: Record<CoverageState, string> = {
  programme: "Programme de parti",
  mesures: "Mesures 2027",
  en_cours: "Programme repéré",
  aucun: "Rien de documenté",
};

const STATE_STYLES: Record<CoverageState, string> = {
  programme:
    "border-emerald-700/30 bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100",
  mesures:
    "border-indigo-700/30 bg-indigo-50 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-100",
  en_cours: "border-amber-700/30 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
  aucun: "border-border bg-muted text-muted-foreground",
};

const COUNT_LABELS: Record<CoverageState, string> = {
  programme: "avec un programme de parti",
  mesures: "avec les seules mesures de la candidature",
  en_cours: "avec un programme en cours de traitement",
  aucun: "sans rien de documenté",
};

function CoverageRow({ item }: { item: CoverageItem }) {
  const body = (
    <span className="min-w-0 flex-1 space-y-1">
      <span className="block font-semibold">{item.partyName}</span>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-xs font-semibold",
            STATE_STYLES[item.state]
          )}
        >
          {STATE_LABELS[item.state]}
        </span>
        {item.detail}
      </span>
    </span>
  );

  if (item.href === null) {
    return <li className="flex min-h-14 items-center gap-3 px-4 py-2.5">{body}</li>;
  }
  return (
    <li>
      <Link
        href={item.href}
        prefetch={false}
        className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {body}
        <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

/**
 * Every party with a declared 2027 candidacy and what Poligraph documents for it. The state is
 * written out in each badge, never carried by colour alone.
 */
export function CampaignPartyCoverage({ coverage }: { coverage: CampaignCoverage }) {
  const { items, counts } = coverage;
  const visible = items.slice(0, VISIBLE_COUNT);
  const rest = items.slice(VISIBLE_COUNT);
  const states: CoverageState[] = ["programme", "mesures", "en_cours", "aucun"];

  return (
    <section aria-labelledby="campaign-parties-heading" className="space-y-4">
      <div className="max-w-3xl space-y-2">
        <p className="text-xs font-bold uppercase tracking-widest text-brand-on-surface">
          Présidentielle 2027
        </p>
        <h2
          id="campaign-parties-heading"
          className="font-display text-2xl font-bold tracking-tight"
        >
          Les partis de la campagne
        </h2>
        <p className="leading-relaxed text-muted-foreground">
          {items.length.toLocaleString("fr-FR")} partis portent une candidature déclarée. Voici ce
          que Poligraph documente pour chacun, par ordre alphabétique.
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {states.map((state) => (
          // Number first on screen, label first for assistive technology (dt before dd).
          <div
            key={state}
            className="flex flex-col-reverse justify-end rounded-xl border bg-card p-3"
          >
            <dt className="mt-1 text-xs leading-snug text-muted-foreground sm:text-sm">
              {COUNT_LABELS[state]}
            </dt>
            <dd className="font-display text-2xl font-bold">
              {counts[state].toLocaleString("fr-FR")}
            </dd>
          </div>
        ))}
      </dl>

      <div className="overflow-hidden rounded-xl border bg-card">
        <ul className="divide-y">
          {visible.map((item) => (
            <CoverageRow key={item.key} item={item} />
          ))}
        </ul>
        {rest.length > 0 && (
          <details className="group border-t">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">
                Voir les {rest.length.toLocaleString("fr-FR")} autres partis
              </span>
              <span className="hidden group-open:inline">Masquer les autres partis</span>
              <ChevronDown
                aria-hidden="true"
                className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
              />
            </summary>
            <ul className="divide-y border-t">
              {rest.map((item) => (
                <CoverageRow key={item.key} item={item} />
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
