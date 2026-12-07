import { ActionLink } from "@/components/ui/ActionLink";
import { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, FolderOpen, Folders } from "lucide-react";
import { ChapterHeading } from "@/components/ui/ChapterHeading";
import { SimplePagination } from "@/components/ui/SimplePagination";
import { Card, CardContent } from "@/components/ui/card";

import { AffairesFilterBar } from "@/components/affairs/AffairesFilterBar";
import { AffairHubTiles } from "@/components/affairs/AffairHubTiles";
import { AffairListingCard } from "@/components/affairs/AffairListingCard";
import { SeoIntro } from "@/components/seo/SeoIntro";
import {
  getAffairs,
  getSuperCategoryCounts,
  getCertaintyFacetCounts,
  getAdverseCertaintyCounts,
  getPartiesWithAffairs,
  getPublicPartyMetadataBySlug,
  getPublicAffairPersonMetadata,
} from "@/lib/data/affairs";
import {
  AFFAIR_STATUS_LABELS,
  AFFAIR_SUPER_CATEGORY_LABELS,
  AFFAIR_SUPER_CATEGORY_DESCRIPTIONS,
  type AffairSuperCategory,
} from "@/config/labels";
import { CERTAINTY_LABELS, type CertaintyLevel } from "@/config/certainty";
import { CollectionPageJsonLd } from "@/components/seo/JsonLd";
import { SITE_URL } from "@/config/site";
import { BandeauSurtitre, RubriqueBandeau } from "@/components/ui/RubriqueBandeau";
import { AffairesBandeauFilterForm } from "@/components/affairs/AffairesSearchInput";
import {
  certaintyFilterOptions,
  partyFilterOptions,
  sortFilterOptions,
  superCategoryFilterOptions,
} from "@/components/affairs/affaires-filter-options";
import type { AffairStatus, Involvement } from "@/types";
import { hasActiveListingFilter, listingRobotsMetadata } from "@/lib/seo/listing-robots";
import { AFFAIRES_DEFAULT_TITLE, AFFAIRES_DEFAULT_DESCRIPTION } from "@/lib/seo/affaires-metadata";
import { AFFAIRES_LISTING_FILTER_KEYS } from "@/lib/seo/listing-filters";
import { buildRetourParam } from "@/lib/affairs/listing-return";
import { parsePageParam } from "@/lib/data/query-params";
import {
  DEFAULT_LISTING_INVOLVEMENTS,
  VICTIM_LISTING_INVOLVEMENTS,
} from "@/lib/affairs/public-filters";
import { getPublicAffairCases } from "@/lib/data/affair-case";
import { openGraph } from "@/lib/seo/open-graph";

export const revalidate = 300; // 5 minutes — CDN edge cache with ISR

interface PageProps {
  searchParams: Promise<{
    search?: string;
    personne?: string;
    sort?: string;
    status?: string;
    supercat?: string;
    category?: string;
    certainty?: string;
    page?: string;
    parti?: string;
    mode?: string;
  }>;
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const params = await searchParams;
  const partiSlug = params.parti || "";
  const statusKey = params.status || "";
  const superCatKey = (params.supercat || "") as AffairSuperCategory | "";
  const certaintyKey = (params.certainty || "") as CertaintyLevel | "";

  let title = AFFAIRES_DEFAULT_TITLE;
  let description = AFFAIRES_DEFAULT_DESCRIPTION;
  const party = partiSlug ? await getPublicPartyMetadataBySlug(partiSlug) : null;

  if (party) {
    title = `Affaires judiciaires — ${party.name} (${party.shortName})`;
    description = `Affaires judiciaires impliquant des élus ${party.name}. Filtrez par statut et catégorie. Sources vérifiées.`;
  } else if (certaintyKey && CERTAINTY_LABELS[certaintyKey]) {
    title = `Affaires judiciaires : ${CERTAINTY_LABELS[certaintyKey]}`;
    description = `Responsables politiques français avec une affaire au niveau "${CERTAINTY_LABELS[certaintyKey]}".`;
  } else if (statusKey && AFFAIR_STATUS_LABELS[statusKey as AffairStatus]) {
    title = `Affaires judiciaires : ${AFFAIR_STATUS_LABELS[statusKey as AffairStatus]}`;
    description = `Responsables politiques français avec une affaire au statut "${AFFAIR_STATUS_LABELS[statusKey as AffairStatus]}".`;
  } else if (superCatKey && AFFAIR_SUPER_CATEGORY_LABELS[superCatKey]) {
    title = `Affaires judiciaires : ${AFFAIR_SUPER_CATEGORY_LABELS[superCatKey]}`;
    description = `${AFFAIR_SUPER_CATEGORY_DESCRIPTIONS[superCatKey]}. Liste des responsables politiques concernés.`;
  }

  // Lot 3b: de-index utility-filtered/paginated/perimeter variants (noindex,follow);
  // bare /affaires (default "mise-en-cause" perimeter) stays indexable. GSC: these
  // /affaires facet URLs get ~0 clicks (the condamnations hub captures the intent).
  const hasNonDefaultMode = params.mode !== undefined && params.mode !== "mise-en-cause";

  const noindex = hasActiveListingFilter(params, AFFAIRES_LISTING_FILTER_KEYS) || hasNonDefaultMode;

  return {
    title,
    description,
    openGraph: openGraph({
      title: `${title} | Poligraph`,
      description,
    }),
    ...listingRobotsMetadata(noindex),
    alternates: {
      canonical: (() => {
        const cp = new URLSearchParams();
        if (party) cp.set("parti", partiSlug);
        if (certaintyKey) cp.set("certainty", certaintyKey);
        if (statusKey) cp.set("status", statusKey);
        if (superCatKey) cp.set("supercat", superCatKey);
        if (params.category) cp.set("category", params.category);
        if (params.mode && params.mode !== "mise-en-cause") cp.set("mode", params.mode);
        const qs = cp.toString();
        return `/affaires${qs ? `?${qs}` : ""}`;
      })(),
    },
  };
}

export default async function AffairesPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const searchFilter = params.search || "";
  const personFilter = params.personne || "";
  const sortFilter = params.sort || "";
  const statusFilter = params.status || "";
  const superCatFilter = (params.supercat || "") as AffairSuperCategory | "";
  const categoryFilter = params.category || "";
  const certaintyFilter = (params.certainty || "") as CertaintyLevel | "";
  const partiFilter = params.parti || "";
  const page = parsePageParam(params.page);
  const mode = (params.mode === "victime" ? "victime" : "mise-en-cause") as
    | "mise-en-cause"
    | "victime";

  // Bare landing: the banner only shows without search, filter, sort, victim mode or page.
  const isLanding =
    !searchFilter &&
    !personFilter &&
    !sortFilter &&
    !statusFilter &&
    !superCatFilter &&
    !categoryFilter &&
    !certaintyFilter &&
    !partiFilter &&
    mode === "mise-en-cause" &&
    page === 1;

  // An unknown ?parti= slug is a 404, not an empty listing: a real party with
  // zero affairs and a slug that does not exist must not render alike. Checked
  // before the listing queries, so an arbitrary slug costs one indexed lookup
  // instead of a full page render.
  // The name is kept, not just the existence: the empty state names the party
  // rather than claiming the whole base holds nothing.
  const partyMeta = partiFilter ? await getPublicPartyMetadataBySlug(partiFilter) : null;
  if (partiFilter && !partyMeta) {
    notFound();
  }

  const personMeta = personFilter ? await getPublicAffairPersonMetadata(personFilter) : null;
  if (personFilter && !personMeta) notFound();

  const activeInvolvements: Involvement[] =
    mode === "victime" ? [...VICTIM_LISTING_INVOLVEMENTS] : [...DEFAULT_LISTING_INVOLVEMENTS];

  const [
    { affairs, total, totalPages },
    superCounts,
    certaintyCounts,
    adverseCertaintyCounts,
    partiesWithAffairs,
    publicCases,
  ] = await Promise.all([
    getAffairs(
      searchFilter || undefined,
      statusFilter,
      superCatFilter || undefined,
      categoryFilter,
      undefined, // severity — removed from public filters
      page,
      activeInvolvements,
      partiFilter || undefined,
      sortFilter || undefined,
      certaintyFilter || undefined,
      personFilter || undefined
    ),
    // Facets, page total and result count all count the cards of the listed perimeter, a witness
    // included; the hub tile counts only the convictions of the person prosecuted, like the
    // condamnations page it leads to.
    getSuperCategoryCounts(activeInvolvements),
    getCertaintyFacetCounts(activeInvolvements),
    getAdverseCertaintyCounts(),
    getPartiesWithAffairs(),
    isLanding ? getPublicAffairCases() : Promise.resolve([]),
  ]);

  const totalAffairs = Object.values(superCounts).reduce((a, b) => a + b, 0);

  // Serialise the active perimeter so each card's detail link can offer a
  // non-destructive "Retour aux N résultats" (read client-side on the detail
  // page via tab-local storage; anchors keep the canonical content URL).
  const retourParam = buildRetourParam({
    search: searchFilter,
    personne: personFilter,
    sort: sortFilter,
    status: statusFilter,
    supercat: superCatFilter,
    category: categoryFilter,
    certainty: certaintyFilter,
    parti: partiFilter,
    mode: mode !== "mise-en-cause" ? mode : "",
  });

  // Build URL helper (only used for super-category cards + pagination)
  function buildUrl(params: Record<string, string>) {
    const url = new URL("/affaires", "http://localhost");
    for (const [k, v] of Object.entries(params)) {
      if (v) url.searchParams.set(k, v);
    }
    if (personFilter) url.searchParams.set("personne", personFilter);
    if (mode !== "mise-en-cause") url.searchParams.set("mode", mode);
    const search = url.searchParams.toString();
    return search ? `/affaires?${search}` : "/affaires";
  }

  const hasFilters = Boolean(
    searchFilter ||
    personFilter ||
    statusFilter ||
    superCatFilter ||
    categoryFilter ||
    certaintyFilter ||
    partiFilter
  );
  const partyOptions = partiesWithAffairs.map((p) => ({
    slug: p.slug as string,
    shortName: p.shortName,
    name: p.name,
    count: p._count.affairsAtTime,
  }));
  const compteur = `${totalAffairs.toLocaleString("fr-FR")} affaire${totalAffairs !== 1 ? "s" : ""} documentée${totalAffairs !== 1 ? "s" : ""} avec sources vérifiables`;
  const seoIntro = (
    <div className="sr-only">
      <SeoIntro
        text={`${totalAffairs} affaires judiciaires impliquant des responsables politiques, documentées avec sources vérifiables. Mises en examen, procès, condamnations et relaxes.`}
      />
    </div>
  );

  return (
    <>
      <CollectionPageJsonLd
        name="Affaires judiciaires des responsables politiques"
        description="Affaires judiciaires impliquant des responsables politiques français, documentées avec sources vérifiables."
        url={`${SITE_URL}/affaires`}
        numberOfItems={totalAffairs}
      />
      {isLanding && (
        <RubriqueBandeau labelledBy="affaires-titre">
          <div className="max-w-4xl">
            <BandeauSurtitre>Affaires</BandeauSurtitre>
            <h1
              id="affaires-titre"
              className="font-display text-2xl font-extrabold leading-tight tracking-tight sm:mt-4 sm:text-5xl"
            >
              Affaires judiciaires
            </h1>
            {/* Below sm the description leaves the screen, never the presumption of innocence: it
                is the one sentence a reader of this list must see before the first affair. */}
            <p className="mt-2 max-w-2xl text-sm text-white/85 sm:mt-4 sm:text-lg">
              <span className="max-sm:sr-only">
                Procédures visant des responsables politiques, chacune appuyée sur au moins une
                source vérifiable.{" "}
              </span>
              Toute personne mise en cause dans une procédure judiciaire est présumée innocente
              jusqu{"'"}à ce qu{"'"}elle ait été déclarée coupable par une décision de justice
              définitive.
            </p>
            <div className="mt-3 sm:mt-6">
              <AffairesBandeauFilterForm
                action="/affaires"
                idPrefix="affaires"
                searchPlaceholder="Nom, mot-clé"
                selects={[
                  {
                    name: "certainty",
                    label: "Certitude",
                    options: certaintyFilterOptions(certaintyCounts),
                  },
                  {
                    name: "supercat",
                    label: "Catégorie",
                    options: superCategoryFilterOptions(superCounts),
                  },
                  { name: "parti", label: "Parti", options: partyFilterOptions(partyOptions) },
                  { name: "sort", label: "Trier", options: sortFilterOptions() },
                ]}
              />
            </div>
            <p className="mt-4 text-sm text-white/85">{compteur}</p>
            {seoIntro}
          </div>
        </RubriqueBandeau>
      )}
      <div className="container mx-auto px-4 pt-4 pb-8">
        {!isLanding && (
          <div className="mb-6">
            <h1 className="text-3xl font-display font-extrabold tracking-tight mb-1">
              Affaires judiciaires
            </h1>
            {seoIntro}
          </div>
        )}

        {/* Hub tiles: route the strong judicial/statistics/victim intents from the bare listing */}
        <div className="mb-4">
          <AffairHubTiles etabliCount={adverseCertaintyCounts.ETABLI} />
        </div>

        {isLanding && publicCases.length > 0 && (
          <section aria-labelledby="dossiers-communs" className="mb-8">
            <ChapterHeading
              icon={Folders}
              id="dossiers-communs"
              title="Dossiers communs"
              className="mt-2"
            />
            <p className="mt-2 text-sm text-muted-foreground">
              Des fiches nées d&apos;une même procédure. Le dossier ne dit rien du rôle de chacun.
            </p>
            {/* A directory of procedures, without attributing a judicial status by association:
                no face and no status on a tile, only the title and the number of fiches. */}
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {publicCases.map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/affaires/dossiers/${c.slug}`}
                    prefetch={false}
                    className="group flex h-full min-h-11 items-start gap-3 rounded-2xl border bg-card p-3.5 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                  >
                    <span
                      aria-hidden="true"
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teinte text-primary"
                    >
                      <FolderOpen className="h-[18px] w-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-[15px] leading-snug font-bold group-hover:underline">
                        {c.title}
                      </span>
                      <span className="mt-0.5 block text-sm text-muted-foreground tabular-nums">
                        {c.publicFicheCount} fiches
                      </span>
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="mt-2.5 h-4 w-4 shrink-0 text-muted-foreground"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Victim mode methodology note */}
        {mode === "victime" && (
          <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-800 dark:bg-blue-950/30">
            <p className="text-sm text-blue-800 dark:text-blue-300">
              Affaires pour lesquelles un élu est victime ou plaignant, documentées par au moins une
              source journalistique vérifiable.{" "}
              <a href="/sources" className="underline hover:no-underline">
                En savoir plus
              </a>
            </p>
          </div>
        )}

        {/* Banner when filtered by party */}
        {partiFilter &&
          (() => {
            const matchedParty = partiesWithAffairs.find((p) => p.slug === partiFilter);
            return matchedParty ? (
              <div className="mb-4 p-3 rounded-lg border border-border bg-muted/30 flex items-center justify-between flex-wrap gap-2">
                <p className="text-sm text-muted-foreground">
                  Affaires filtrées par {matchedParty.name}
                </p>
                <ActionLink href={`/affaires/parti/${partiFilter}`}>
                  Voir la page complète {matchedParty.shortName}
                </ActionLink>
              </div>
            ) : null;
          })()}

        {/* Compact filter bar: on the bare landing, the banner form carries the filters */}
        {!isLanding && (
          <AffairesFilterBar
            mode={mode}
            currentFilters={{
              search: searchFilter,
              personne: personFilter,
              sort: sortFilter,
              certainty: certaintyFilter,
              parti: partiFilter,
              category: categoryFilter,
              supercat: superCatFilter,
              status: statusFilter,
            }}
            personName={personMeta?.fullName}
            parties={partyOptions}
            certaintyCounts={certaintyCounts}
            superCounts={superCounts}
          />
        )}

        {/* Condamnations hub callout when ETABLI certainty is active */}
        {certaintyFilter === "ETABLI" && (
          <div className="mb-4 rounded-lg border border-primary/30 bg-primary/5 p-3 flex items-center justify-between gap-3 flex-wrap">
            <p className="text-sm">
              Une page dédiée aux condamnations est désormais disponible, avec vue par mandat et
              taux par parti.
            </p>
            <ActionLink href="/affaires/condamnations?certainty=etabli">
              Voir le hub Condamnations
            </ActionLink>
          </div>
        )}

        {/* Results count: same perimeter as the page total, so the two numbers share a unit */}
        {!isLanding && (
          <p className="text-sm text-muted-foreground mb-4" aria-live="polite">
            {hasFilters ? (
              <>
                <strong className="text-foreground">
                  {total.toLocaleString("fr-FR")} affaire{total > 1 ? "s" : ""}
                </strong>{" "}
                {total > 1 ? "correspondent" : "correspond"} à ces critères sur{" "}
                {totalAffairs.toLocaleString("fr-FR")} documentée{totalAffairs !== 1 ? "s" : ""}.{" "}
                <Link href="/affaires" className="font-medium link-inline">
                  Tout réinitialiser
                </Link>
              </>
            ) : (
              compteur
            )}
          </p>
        )}

        {/* Results */}
        {affairs.length > 0 ? (
          <>
            <div className="space-y-4">
              {affairs.map((affair) => (
                <AffairListingCard
                  key={affair.id}
                  affair={affair}
                  retour={retourParam}
                  resultCount={total}
                />
              ))}
            </div>

            {/* Pagination */}
            <SimplePagination
              page={page}
              totalPages={totalPages}
              buildUrl={(p) =>
                buildUrl({
                  search: searchFilter,
                  page: String(p),
                  sort: sortFilter,
                  certainty: certaintyFilter,
                  supercat: superCatFilter,
                  category: categoryFilter,
                  parti: partiFilter,
                })
              }
            />
          </>
        ) : (
          <Card>
            <CardContent className="py-12 text-center">
              <p className="text-muted-foreground mb-2">
                Aucune affaire documentée
                {personMeta
                  ? ` pour ${personMeta.fullName}`
                  : partyMeta
                    ? ` pour ${partyMeta.name}`
                    : searchFilter ||
                        certaintyFilter ||
                        superCatFilter ||
                        statusFilter ||
                        categoryFilter
                      ? " avec ces filtres"
                      : ""}
              </p>
              <p className="text-sm text-muted-foreground">
                Les affaires sont ajoutées avec des sources vérifiables. Notre base est enrichie
                régulièrement et ne prétend pas à l&apos;exhaustivité.
              </p>
              {hasFilters && (
                <Link
                  href="/affaires"
                  className="mt-4 inline-flex min-h-11 items-center font-medium link-inline"
                >
                  Tout réinitialiser
                </Link>
              )}
            </CardContent>
          </Card>
        )}

        {/* Info box */}
        <Card className="mt-8 border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/30">
          <CardContent className="pt-6">
            <h3 className="mb-2 font-semibold text-blue-900 dark:text-blue-200">
              À propos des données
            </h3>
            <p className="text-sm text-blue-800 dark:text-blue-300">
              Les affaires listées sont issues de sources publiques vérifiables (articles de presse,
              décisions de justice) et font l&apos;objet d&apos;une validation éditoriale avant
              publication. Les procédures en cours sont présentées avec rappel de la présomption
              d&apos;innocence. Les issues favorables (relaxe, acquittement, non-lieu, classement
              sans suite) sont distinguées des condamnations ; l&apos;action publique éteinte par
              prescription est signalée comme telle.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
