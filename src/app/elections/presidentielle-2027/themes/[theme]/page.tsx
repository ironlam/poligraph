import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { CollectionPageJsonLd, ItemListJsonLd } from "@/components/seo/JsonLd";
import { SITE_URL } from "@/config/site";
import { THEME_CATEGORY_LABELS } from "@/config/labels";
import { getSubjectPageData } from "@/lib/data/subject-page";
import { parseThemeSlug, PRESIDENTIELLE_2027_SLUG, themeToSlug } from "@/lib/presidentielle/themes";
import { FactCheckThemeBridgeLoader } from "@/components/elections/FactCheckThemeBridgeLoader";
import { ParliamentThemeBridgeLoader } from "@/components/elections/ParliamentThemeBridgeLoader";
import { SubjectComparison } from "./_components/SubjectComparison";

// ISR: 24h backstop. Real changes propagate on demand: a measure write busts election-measures:<id>.
export const revalidate = 86400;

// Empty on purpose: the theme slugs are known, but nothing is prerendered at build time, so a
// build does not pay thirteen database-heavy renders. The mere
// presence of generateStaticParams is what makes the route ISR-cacheable instead
// of fully dynamic, so the `revalidate` above finally applies. Each URL is
// rendered on first request, then served from cache until the next revalidation.
// Same pattern and same reasoning as /parlement/votes/[slug].
//
// Only safe while this route does NOT read `searchParams`: that would keep it
// dynamic whatever it declares, and combining the two with the "use cache" data
// functions triggers DYNAMIC_SERVER_USAGE.
export async function generateStaticParams() {
  return [];
}

interface PageProps {
  params: Promise<{ theme: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { theme: themeParam } = await params;
  const theme = parseThemeSlug(themeParam);
  if (theme === null) {
    return {
      title: "Thème introuvable | Présidentielle 2027",
      robots: { index: false, follow: true },
    };
  }

  const data = await getSubjectPageData(PRESIDENTIELLE_2027_SLUG, theme);
  const label = THEME_CATEGORY_LABELS[theme];
  // The subject page stays out of the index until it clears its publication gate (spec §4): below the
  // gate there is no comparison to index, only an explicit "not yet available" state.
  const publishable = data?.publishable ?? false;

  return {
    title: `${label} : les mesures des candidats | Présidentielle 2027`,
    description: `Ce que les candidats à la présidentielle 2027 proposent sur le thème ${label}.`,
    robots: publishable ? undefined : { index: false, follow: true },
    // Derived from the parsed theme rather than echoed from the request, so tracking and share
    // variants of the URL all name the one subject page as canonical.
    alternates: {
      canonical: `/elections/${PRESIDENTIELLE_2027_SLUG}/themes/${themeToSlug(theme)}`,
    },
  };
}

export default async function SubjectPage({ params }: PageProps) {
  const { theme: themeParam } = await params;
  const theme = parseThemeSlug(themeParam);
  if (theme === null) notFound();

  const data = await getSubjectPageData(PRESIDENTIELLE_2027_SLUG, theme);
  if (data === null) notFound();

  const label = THEME_CATEGORY_LABELS[theme];
  const pageUrl = `${SITE_URL}/elections/${PRESIDENTIELLE_2027_SLUG}/themes/${themeToSlug(theme)}`;
  // The candidates who propose something on the theme, one entry each: bounded by the field of
  // candidacies, whatever the number of measures grows to (the count goes in numberOfItems).
  const candidatesWithMeasures = data.candidates.filter(
    (entry) => entry.measures.length > 0 && entry.candidate.politicianSlug !== null
  );

  return (
    <div className="container mx-auto space-y-4 px-4 pt-4 pb-8">
      {/* Structured data only once the page is indexable (#1573): below the publication gate it
          shows a "not yet available" state, not a collection. */}
      {data.publishable && (
        <>
          <CollectionPageJsonLd
            name={`${label} : les mesures des candidats à la présidentielle 2027`}
            description={`Ce que les candidats à la présidentielle 2027 proposent sur le thème ${label}.`}
            url={pageUrl}
            numberOfItems={data.totalMeasuresOnTheme}
            dateModified={data.lastReviewedAt?.toISOString()}
          />
          <ItemListJsonLd
            name={`Candidats ayant des mesures publiées sur le thème ${label}`}
            url={pageUrl}
            items={candidatesWithMeasures.map((entry) => ({
              name: entry.candidate.candidateName,
              url: `${SITE_URL}/elections/${PRESIDENTIELLE_2027_SLUG}/candidats/${entry.candidate.politicianSlug}`,
            }))}
          />
        </>
      )}
      <Breadcrumb
        items={[
          { label: "Élections", href: "/elections" },
          { label: "Présidentielle 2027", href: "/elections/presidentielle-2027" },
          { label: "Thématiques", href: "/elections/presidentielle-2027/themes" },
          { label: THEME_CATEGORY_LABELS[theme] },
        ]}
      />
      {theme === "EDUCATION_CULTURE" && (
        <p className="text-sm text-muted-foreground">
          Cette ancienne rubrique rassemble les mesures qui restent à classer. Retrouvez les
          propositions déjà classées dans{" "}
          <Link
            className="link-inline"
            href="/elections/presidentielle-2027/themes/education-recherche"
          >
            Éducation et recherche
          </Link>{" "}
          et{" "}
          <Link className="link-inline" href="/elections/presidentielle-2027/themes/culture">
            Culture
          </Link>
          .
        </p>
      )}
      <SubjectComparison
        data={data}
        parliamentBridge={
          <>
            <ParliamentThemeBridgeLoader theme={theme} source="theme" />
            <FactCheckThemeBridgeLoader theme={theme} />
          </>
        }
      />
    </div>
  );
}
