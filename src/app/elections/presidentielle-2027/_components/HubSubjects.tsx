import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ThemeIcon } from "@/components/ui/ThemeIcon";
import { Fold } from "@/components/ui/Fold";
import { THEME_ACCENT_BAR } from "@/config/labels";
import { PUBLICATION_GATES } from "@/config/publication-gates";
import type { HubTheme } from "@/lib/data/hub";
import type { FeaturedSubtopic } from "@/lib/data/themes-index";
import { isHistoricalPresidentialTheme } from "@/lib/presidentielle/themes";

/** Themes shown before the fold on a phone: two rows of three from `sm` up. */
const VISIBLE_ON_PHONE = 6;

/**
 * From `sm` up, where `::details-content` is supported, the folded themes are forced visible and
 * the summary removed, so the grid reads as one list (same pattern as DepartementSection). Older
 * browsers keep a working disclosure: the themes are never unreachable, and always in the HTML.
 */
const UNFOLD_FROM_SM =
  "sm:supports-[selector(::details-content)]:[&::details-content]:[content-visibility:visible]";
const SUMMARY_HIDDEN_FROM_SM = "sm:supports-[selector(::details-content)]:hidden";

function ThemeLink({ theme }: { theme: HubTheme }) {
  return (
    <li>
      <Link
        href={`/elections/presidentielle-2027/themes/${theme.slug}`}
        prefetch={false}
        className="flex min-h-11 items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2 transition-colors hover:border-primary hover:bg-muted/40 active:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none"
      >
        <span
          aria-hidden="true"
          className={`h-6 w-1 shrink-0 rounded-full ${THEME_ACCENT_BAR[theme.theme]}`}
        />
        <ThemeIcon theme={theme.theme} className="h-[18px] w-[18px] text-primary" />
        <span className="min-w-0 flex-1 text-sm font-medium">{theme.label}</span>
        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

const GRID = "grid gap-2 sm:grid-cols-2 lg:grid-cols-3";

/**
 * The subjects, named on the hub home instead of hidden behind a single card, with the most
 * documented subtopics as shortcuts. The one place the hub lists them: the tab « Thèmes » leads
 * to the full index.
 *
 * Historical themes (the old taxonomy, kept readable while measures wait in them) are left out:
 * they are not subjects, and counting them made the heading disagree with the corpus state.
 * Closed subjects stay linked because their page explains what is missing.
 */
export function HubSubjects({
  themes,
  subtopics = [],
}: {
  themes: HubTheme[];
  subtopics?: FeaturedSubtopic[];
}) {
  const subjects = themes.filter((theme) => !isHistoricalPresidentialTheme(theme.theme));
  const openCount = subjects.filter((theme) => theme.publishable).length;
  const required = PUBLICATION_GATES.pageSujet.minCandidaciesWithVerifiedMeasure;
  let heading = `${openCount} thématiques peuvent déjà être comparées`;
  if (openCount === 1) heading = "1 thématique peut déjà être comparée";
  if (openCount > 1 && openCount === subjects.length) {
    heading = `${openCount} thématiques, toutes comparables`;
  }
  const visible = subjects.slice(0, VISIBLE_ON_PHONE);
  const folded = subjects.slice(VISIBLE_ON_PHONE);

  return (
    <section aria-labelledby="hub-sujets" className="space-y-3">
      <div className="space-y-1">
        <h2 id="hub-sujets" className="font-display text-xl font-bold tracking-tight md:text-2xl">
          {heading}
        </h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Une thématique s&apos;ouvre à la comparaison quand au moins {required} candidatures y
          portent une mesure sourcée et relue.
        </p>
      </div>

      {subtopics.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="text-xs font-bold text-muted-foreground-strong">Sujets précis</h3>
          {/* One scrolling row on a phone, wrapped from sm up: every link stays in the HTML. */}
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
            {subtopics.map((subtopic) => (
              <li key={subtopic.slug} className="shrink-0">
                <Link
                  href={{
                    pathname: "/elections/presidentielle-2027/recherche",
                    query: { "sous-theme": subtopic.slug },
                  }}
                  prefetch={false}
                  className="flex min-h-11 flex-col justify-center rounded-full border border-border bg-card px-4 py-1.5 leading-tight transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none"
                >
                  <span className="whitespace-nowrap text-sm font-semibold">{subtopic.label}</span>
                  <span className="hidden text-[11px] text-muted-foreground sm:block">
                    {subtopic.themeLabel}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ul className={GRID}>
        {visible.map((theme) => (
          <ThemeLink key={theme.theme} theme={theme} />
        ))}
      </ul>
      {folded.length > 0 && (
        <Fold
          className={UNFOLD_FROM_SM}
          summaryClassName={SUMMARY_HIDDEN_FROM_SM}
          summary={`Voir les ${folded.length} autres thématiques`}
        >
          <ul className={`${GRID} mt-2`}>
            {folded.map((theme) => (
              <ThemeLink key={theme.theme} theme={theme} />
            ))}
          </ul>
        </Fold>
      )}
    </section>
  );
}
