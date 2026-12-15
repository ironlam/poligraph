import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { ArrowRight, Info } from "lucide-react";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { buttonVariants } from "@/components/ui/button";
import { CollectionPageJsonLd } from "@/components/seo/JsonLd";
import { getHubCandidacyField, getHubMeasureContext } from "@/lib/data/hub";
import { getLatestPlatformsPerParty } from "@/lib/data/platforms";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { SITE_URL } from "@/config/site";
import { cn } from "@/lib/utils";
import { buildAxisComparisons } from "@/lib/programmes/axis-comparison";
import { buildCampaignCoverage } from "@/lib/programmes/campaign-coverage";
import { PartyAxisComparison } from "@/components/programmes/PartyAxisComparison";
import { CampaignPartyCoverage } from "@/components/programmes/CampaignPartyCoverage";
import { hasActiveListingFilter, listingRobotsMetadata } from "@/lib/seo/listing-robots";
import { PRESIDENTIAL_CANDIDATES_FILTER_KEYS } from "@/lib/seo/listing-filters";

export const revalidate = 300;

const PRESIDENTIAL_HUB_PATH = `/elections/${PRESIDENTIELLE_2027_SLUG}`;

// "Programmes politiques" and "2027" are the words people search this page with. Without them in
// the title and the h1, the page lost the first place on "programme politique" and four positions
// on "programmes politiques 2027", and the hub did not take those searches over.
const PAGE_TITLE = "Programmes politiques 2027 et programmes des partis";
const PAGE_HEADING = "Programmes politiques : partis et présidentielle 2027";

const baseMetadata: Metadata = {
  title: PAGE_TITLE,
  description:
    "Les programmes des partis politiques français, axe par axe, avec l'élection de référence. Pour 2027, comparez les programmes politiques des candidats à la présidentielle.",
  alternates: { canonical: "/programmes" },
};

/**
 * The 2027 entry point: the comparison once the hub clears its publication gate, the candidacies
 * before that, so the line never promises a comparison that is not open yet.
 */
function getPresidentialLink(hubPublishable: boolean): { href: string; label: string } {
  if (hubPublishable) {
    return {
      href: PRESIDENTIAL_HUB_PATH,
      label: "Présidentielle 2027 : comparer les programmes des candidats",
    };
  }
  return {
    href: `${PRESIDENTIAL_HUB_PATH}/candidats`,
    label: "Présidentielle 2027 : voir les candidatures",
  };
}

type ProgrammesPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ searchParams }: ProgrammesPageProps): Promise<Metadata> {
  const params = await searchParams;
  const flatParams = Object.fromEntries(
    Object.entries(params ?? {}).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value,
    ])
  );

  return {
    ...baseMetadata,
    // The presidential directory used to be embedded here. Its filter parameters may still reach
    // this address from old links: they stay out of the index, the bare page stays indexable.
    ...listingRobotsMetadata(
      hasActiveListingFilter(flatParams, PRESIDENTIAL_CANDIDATES_FILTER_KEYS)
    ),
  };
}

export default async function ProgrammesPage({}: ProgrammesPageProps) {
  if (!(await isFeatureEnabled("PROGRAMMES_ENABLED"))) notFound();

  const [platforms, presidentialContext, candidacies] = await Promise.all([
    getLatestPlatformsPerParty(),
    getHubMeasureContext(PRESIDENTIELLE_2027_SLUG),
    getHubCandidacyField(PRESIDENTIELLE_2027_SLUG),
  ]);
  const comparisons = buildAxisComparisons(platforms);
  const coverage = buildCampaignCoverage(candidacies, platforms);
  const presidentialLink = getPresidentialLink(presidentialContext?.hubPublishable === true);

  return (
    <div className="container mx-auto px-4 pt-4 pb-8">
      <CollectionPageJsonLd
        name={PAGE_TITLE}
        description="Les derniers programmes politiques officiels documentés des partis français, avec l'élection de référence, et l'accès aux programmes de la présidentielle 2027."
        url={`${SITE_URL}/programmes`}
        numberOfItems={platforms.length}
      />
      <Breadcrumb items={[{ label: "Programmes" }]} />

      <main className="mt-6 space-y-10">
        <header className="max-w-3xl space-y-2">
          <h1 className="font-display text-3xl font-extrabold tracking-tight md:text-5xl">
            {PAGE_HEADING}
          </h1>
          <p className="text-base leading-relaxed text-muted-foreground md:text-lg">
            Les programmes politiques officiels des partis, axe par axe, tels que documentés par
            Poligraph. L’élection de référence est indiquée sur chaque programme.
          </p>
          {/* Presidential programmes are compared on the hub; this page covers party platforms
              and only links there, so the two pages answer different searches. */}
          <Link
            href={presidentialLink.href}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-auto min-h-11 w-full justify-between whitespace-normal py-2 text-left sm:w-auto"
            )}
          >
            {presidentialLink.label}
            <ArrowRight aria-hidden="true" />
          </Link>
        </header>

        {comparisons.length > 0 && (
          <section aria-labelledby="axis-comparison-heading" className="space-y-3">
            <div className="max-w-3xl space-y-2">
              <h2
                id="axis-comparison-heading"
                className="font-display text-2xl font-bold tracking-tight"
              >
                Où se situent les partis
              </h2>
              <p className="leading-relaxed text-muted-foreground">
                La position de chaque parti sur un axe, d’après son dernier programme documenté.
                Touchez un parti pour lire l’extrait et la source. Seules les positions sourcées
                sont comparées.
              </p>
            </div>
            <PartyAxisComparison comparisons={comparisons} />
          </section>
        )}

        {coverage.items.length > 0 && <CampaignPartyCoverage coverage={coverage} />}

        <section aria-labelledby="parties-heading" className="space-y-5">
          <div className="max-w-3xl space-y-2">
            <h2 id="parties-heading" className="font-display text-2xl font-bold tracking-tight">
              Derniers programmes documentés par parti
            </h2>
            <p className="leading-relaxed text-muted-foreground">
              Cette collection rassemble les programmes officiels associés à une élection. Elle
              complète le suivi des programmes propres aux candidats à la présidentielle.
            </p>
          </div>

          <div className="flex gap-3 rounded-xl border bg-muted/30 p-4">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-muted-foreground">
              Chaque parti est présenté d’après le dernier programme qu’il a publié, avec l’élection
              dont il est issu. Les positions par axe sont rédigées par Poligraph à partir d’un
              extrait du programme, cité avec sa source.{" "}
              <Link href="/sources" className="font-medium link-inline">
                Consulter nos sources
              </Link>
            </p>
          </div>

          {platforms.length === 0 ? (
            <p className="rounded-xl border p-6 text-muted-foreground">
              Aucun programme de parti n’est enregistré pour le moment.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {platforms.map((platform) => (
                <Link
                  key={platform.id}
                  href={`/partis/${platform.party?.slug}/programme`}
                  className="group flex min-h-24 items-center gap-3 rounded-xl border bg-card p-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  prefetch={false}
                >
                  {platform.party?.logoUrl && (
                    <Image
                      src={platform.party.logoUrl}
                      alt={`Logo de ${platform.party.name}`}
                      width={48}
                      height={48}
                      className="h-12 w-12 shrink-0 rounded-lg border object-contain p-1"
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">
                      {platform.party?.name ?? "Parti inconnu"}
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">
                      {platform._count.proposals} axe
                      {platform._count.proposals > 1 ? "s" : ""} documenté
                      {platform._count.proposals > 1 ? "s" : ""}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {platform.election.title}
                    </span>
                  </span>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
