import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Mail } from "lucide-react";
import { HexPattern } from "@/components/ui/HexPattern";
import {
  BandeauFilAriane,
  BandeauSurtitre,
  RubriqueBandeau,
} from "@/components/ui/RubriqueBandeau";
import { AddToCalendar } from "@/components/elections/AddToCalendar";
import { CollectionPageJsonLd, EventJsonLd } from "@/components/seo/JsonLd";
import { getHubCandidacyField, getHubLatestUpdates, getHubMeasureContext } from "@/lib/data/hub";
import { getHubPress, type HubPressArticle } from "@/lib/data/hub-press";
import {
  isHistoricalPresidentialTheme,
  PRESIDENTIELLE_2027_SLUG,
  THEMES_IN_ORDER,
} from "@/lib/presidentielle/themes";
import { presidentialHubCopy } from "@/lib/presidentielle/candidacy-field-summary";
import { daysUntil } from "@/lib/elections/countdown";
import { formatDate } from "@/lib/utils";
import { SITE_URL } from "@/config/site";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { HubExplore } from "./_components/HubPrimaryPaths";
import { DaysUntilBadge } from "./_components/DaysUntilBadge";
import { HubClosedState } from "./_components/HubClosedState";
import { HubCorpusState } from "./_components/HubCorpusState";
import { HubLatestUpdates } from "./_components/HubLatestUpdates";
import { HubPress } from "./_components/HubPress";
import { HubComparisonLauncher } from "./_components/HubComparisonLauncher";
import { HubSubjects } from "./_components/HubSubjects";
import { HubReaderGuides } from "./_components/HubReaderGuides";
import { PresidentialHubNav } from "./_components/PresidentialHubNav";
import { PresidentialCorpusSearch } from "./_components/PresidentialCorpusSearch";

// ISR: 24h backstop. Real changes propagate on demand: a measure write busts election-measures:<id>.
export const revalidate = 86400;

// Read by the metadata and by the page: one query per render.
const getField = cache(() => getHubCandidacyField(PRESIDENTIELLE_2027_SLUG));

function countOfficial(field: { status: string | null }[]): number {
  return field.filter((candidacy) => candidacy.status === "OFFICIAL").length;
}

export async function generateMetadata(): Promise<Metadata> {
  const [context, field] = await Promise.all([
    getHubMeasureContext(PRESIDENTIELLE_2027_SLUG),
    getField(),
  ]);
  const copy = presidentialHubCopy(countOfficial(field));
  // The hub stays out of search results until the themes index clears its own publication
  // gate (spec §4): below the gate there is nothing to send readers to yet.
  const publishable = context !== null && context.hubPublishable;

  return {
    title: copy.title,
    description: copy.description,
    robots: publishable ? undefined : { index: false, follow: true },
    alternates: { canonical: "/elections/presidentielle-2027" },
  };
}

export default async function PresidentialHubPage() {
  const [field, context, latestUpdates, programmesEnabled, pressEnabled] = await Promise.all([
    getField(),
    getHubMeasureContext(PRESIDENTIELLE_2027_SLUG),
    getHubLatestUpdates(PRESIDENTIELLE_2027_SLUG),
    isFeatureEnabled("PROGRAMMES_ENABLED"),
    // Editorial switch: press-to-candidate links are automatic, the team opens the block once
    // it trusts them (created and toggled in /admin/feature-toggles; absent means off).
    isFeatureEnabled("PRESIDENTIELLE_PRESSE_ENABLED"),
  ]);
  if (context === null) notFound();

  let press: HubPressArticle[] = [];
  if (pressEnabled) press = await getHubPress(PRESIDENTIELLE_2027_SLUG);
  let activityLayout = "grid gap-8";
  if (latestUpdates.length > 0 && press.length > 0) {
    activityLayout = "grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]";
  }

  const themeCount = THEMES_IN_ORDER.length;
  // The old taxonomy's themes stay readable on their own pages, never offered from the hub.
  const subjects = context.themes.filter((theme) => !isHistoricalPresidentialTheme(theme.theme));
  const copy = presidentialHubCopy(countOfficial(field));

  const calendarLink = context.round1Date && (
    <AddToCalendar
      title={context.electionTitle}
      round1Date={context.round1Date}
      round2Date={context.round2Date}
      slug={PRESIDENTIELLE_2027_SLUG}
      dateConfirmed={context.dateConfirmed}
    />
  );

  return (
    <>
      {context.round1Date && (
        <EventJsonLd
          name={context.electionTitle}
          description={context.electionDescription || undefined}
          startDate={context.round1Date.toISOString()}
          location="France"
          url={`${SITE_URL}/elections/${PRESIDENTIELLE_2027_SLUG}`}
        />
      )}
      <CollectionPageJsonLd
        name="Présidentielle 2027 : programmes et mesures des candidatures"
        description="Comparer les candidatures à l'élection présidentielle 2027, leurs mesures sourcées et les votes parlementaires disponibles par sujet."
        url={`${SITE_URL}/elections/${PRESIDENTIELLE_2027_SLUG}`}
        numberOfItems={context.verifiedMeasureCount}
      />
      <RubriqueBandeau labelledBy="hub-title" className="relative">
        <HexPattern className="pointer-events-none absolute inset-0 text-white opacity-[0.06]" />
        <div className="relative space-y-3 sm:space-y-6">
          {/* From sm up: on a phone the lone "Élections" link pushed the title down. The other
              elections are one tap away in the menu, and linked at the foot of this page. */}
          <div className="max-sm:hidden">
            <BandeauFilAriane
              items={[{ label: "Élections", href: "/elections" }, { label: "Présidentielle 2027" }]}
            />
          </div>
          <header className="max-w-3xl space-y-3">
            <BandeauSurtitre>Présidentielle 2027</BandeauSurtitre>
            <h1
              id="hub-title"
              className="font-display text-xl font-extrabold leading-tight tracking-tight sm:text-3xl md:text-5xl"
            >
              {copy.heading}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-white/85 max-sm:sr-only md:text-lg">
              {copy.lead}
            </p>
            {context.round1Date && (
              <p className="flex flex-wrap items-center gap-2 text-sm text-white/85">
                <DaysUntilBadge
                  targetDate={context.round1Date.toISOString()}
                  serverDays={daysUntil(context.round1Date, new Date())}
                  className="rounded-full border border-white/40 bg-white/10 px-2.5 py-0.5 font-display font-bold text-white"
                />
                <span>
                  1er tour le {formatDate(context.round1Date)}
                  {!context.dateConfirmed && ", date non confirmée"}
                </span>
              </p>
            )}
          </header>
          <PresidentialCorpusSearch />
        </div>
      </RubriqueBandeau>

      <div className="container mx-auto space-y-8 px-4 pt-4 pb-8">
        <PresidentialHubNav active="overview" />

        <HubExplore
          candidacies={field}
          comparison={<HubComparisonLauncher candidacies={field} themes={subjects} />}
        />

        {/* Below the gate the body says so too, instead of leaving the state in a meta tag. */}
        {!context.hubPublishable && (
          <HubClosedState
            verifiedMeasureCount={context.verifiedMeasureCount}
            themeCount={themeCount}
          />
        )}

        <HubSubjects themes={context.themes} subtopics={context.featuredSubtopics} />

        <div className={activityLayout}>
          <HubLatestUpdates updates={latestUpdates} lastReviewedAt={context.lastReviewedAt} />
          <HubPress articles={press} />
        </div>

        <HubReaderGuides guides={context.featuredReaderGuides} />

        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <HubCorpusState
            electionTitle={context.electionTitle}
            round1Date={context.round1Date}
            round2Date={context.round2Date}
            dateConfirmed={context.dateConfirmed}
            verifiedMeasureCount={context.verifiedMeasureCount}
            themeCount={themeCount}
            comparableThemeCount={context.publishableSubjectPageCount}
            lastReviewedAt={context.lastReviewedAt}
            calendarLink={calendarLink}
          />

          <section
            aria-labelledby="campaign-contact-title"
            className="flex flex-col justify-center gap-3 rounded-2xl border border-border bg-card p-4 sm:p-5"
          >
            <div>
              {/* Non-breaking spaces: the question mark never wraps alone on a phone. */}
              <h2
                id="campaign-contact-title"
                className="font-display text-base font-bold sm:text-lg"
              >
                Vous représentez une équipe de{"\u00a0"}campagne{"\u00a0"}?
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground max-sm:hidden">
                Envoyez-nous le programme officiel, une correction ou une source. Chaque ajout reste
                soumis à la même vérification éditoriale.
              </p>
            </div>
            <a
              href="mailto:contact@poligraph.fr?subject=Présidentielle%202027%20-%20programme%20ou%20correction"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-primary px-4 font-display text-sm font-bold text-primary hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Mail aria-hidden="true" className="h-4 w-4" />
              Contacter Poligraph
            </a>
          </section>
        </div>

        <p className="text-sm text-muted-foreground">
          {programmesEnabled && (
            // The hub carries the candidates' programmes; /programmes carries the party platforms.
            // The anchor names the parties so the two pages do not compete for the same search.
            <>
              Les positions des partis, axe par axe, sont sur la page{" "}
              <Link
                href="/programmes"
                prefetch={false}
                className="font-semibold text-primary underline underline-offset-4 hover:no-underline"
              >
                programmes politiques des partis
              </Link>
              .{" "}
            </>
          )}
          Sénatoriales, municipales, scrutins précédents :{" "}
          <Link
            href="/elections"
            className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4 hover:no-underline"
          >
            toutes les élections
          </Link>
        </p>
      </div>
    </>
  );
}
