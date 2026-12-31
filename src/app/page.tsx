import { Metadata } from "next";
import { getWeeklyRecap, getWeekStart } from "@/lib/data/recap";
import { getFeaturedElection } from "@/lib/data/elections";
import { getHomepageKPIs } from "@/lib/data/homepage";
import { getEnabledFlags } from "@/lib/feature-flags";
import { getNewsletterArticles } from "@/lib/data/newsletter";
import { HomeHero } from "@/components/home/HomeHero";
import { KPIStrip } from "@/components/home/KPIStrip";
import { ElectionBanner } from "@/components/home/ElectionBanner";
import { HomeIntentGrid } from "@/components/home/HomeIntentGrid";
import { WeekFeed, weekFeedHasContent } from "@/components/home/WeekFeed";
import { NewsletterArticles } from "@/components/home/NewsletterArticles";
import { TrustStrip } from "@/components/home/TrustStrip";
import { SupportCampaign } from "@/components/home/SupportCampaign";
import { deriveElectionBannerState } from "@/lib/elections/banner-state";
import { daysUntil } from "@/lib/elections/countdown";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Poligraph - Observatoire citoyen de la politique française",
  description:
    "Suivez les votes, affaires judiciaires, fact-checks et déclarations de patrimoine des politiques français. Sources vérifiables, transparence citoyenne.",
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const now = new Date();
  const currentWeekStart = getWeekStart(now);

  const [kpis, weeklyRecap, featuredElection, enabledFlags, newsletterArticles] = await Promise.all(
    [
      getHomepageKPIs(),
      getWeeklyRecap(currentWeekStart),
      getFeaturedElection(),
      getEnabledFlags(),
      getNewsletterArticles(),
    ]
  );

  // Far from the vote, the presidential card of the grid is the only reminder and carries the
  // countdown. The banner comes back from the last month on, when it has something the card
  // cannot say: the registration deadline, the day of the vote, the results.
  const bannerState =
    featuredElection &&
    deriveElectionBannerState({
      round1Date: featuredElection.round1Date,
      round2Date: featuredElection.round2Date,
      now,
      round1Scores: featuredElection.round1Scores,
      winner: featuredElection.winner,
    });
  const showBanner = featuredElection && bannerState && bannerState.kind !== "FAR";
  const daysToPresidentialRound1 =
    featuredElection?.slug === PRESIDENTIELLE_2027_SLUG && featuredElection.round1Date
      ? daysUntil(featuredElection.round1Date, now)
      : null;

  // On a phone the blocks follow the DOM, the newsletter last before the support appeal. From lg
  // on, the page is a two-column grid where every block spans both columns except the week and
  // the newsletter, marked as halves: dense packing lifts the newsletter into the free column
  // beside the week, so it adds no height. Without a week to show, the newsletter spans both.
  const weekShown = weekFeedHasContent(weeklyRecap);
  const half = weekShown ? { "data-half": "" } : {};

  return (
    <div className="container mx-auto flex flex-col gap-5 px-4 py-4 sm:gap-10 sm:py-8 lg:grid lg:grid-flow-row-dense lg:grid-cols-2 lg:gap-x-6 lg:[&>*:not([data-half])]:col-span-2">
      <HomeHero />

      {showBanner && <ElectionBanner election={featuredElection} now={now} />}

      <HomeIntentGrid
        enabledFlags={enabledFlags}
        daysToPresidentialRound1={daysToPresidentialRound1}
      />

      {weekShown && (
        <div data-half="" className="lg:col-start-1">
          <WeekFeed recap={weeklyRecap} />
        </div>
      )}

      <KPIStrip kpis={kpis} />

      {newsletterArticles.length > 0 && (
        <div {...half} className={weekShown ? "lg:col-start-2" : undefined}>
          <NewsletterArticles articles={newsletterArticles} now={now} />
        </div>
      )}

      <SupportCampaign />

      <TrustStrip />
    </div>
  );
}
