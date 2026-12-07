import { Metadata } from "next";
import Link from "next/link";
import { SimplePagination } from "@/components/ui/SimplePagination";
import { Badge } from "@/components/ui/badge";
import { FactCheckCard } from "@/components/factchecks/FactCheckCard";
import { CorpusBar, ScaleFilter, VerdictStamp } from "@/components/factchecks/VerdictScale";
import { FactChecksFilterBar } from "@/components/factchecks/FactChecksFilterBar";
import { SeoIntro } from "@/components/seo/SeoIntro";
import {
  FACTCHECK_RATING_LABELS,
  FACTCHECK_RATING_DESCRIPTIONS,
  VERDICT_GROUP_LABELS,
  VERDICT_GROUPS,
} from "@/config/labels";
import {
  getFactchecks,
  getFactcheckStats,
  getFactcheckSources,
  getPoliticianNameBySlug,
  getPoliticianFactcheckContext,
} from "@/lib/data/factchecks";
import { BandeauSurtitre, RubriqueBandeau } from "@/components/ui/RubriqueBandeau";
import { CollectionPageJsonLd } from "@/components/seo/JsonLd";
import { listingRobotsMetadata, hasActiveListingFilter } from "@/lib/seo/listing-robots";
import { filteredPoliticianViewMetadata } from "@/lib/seo/factcheck-robots";
import {
  factCheckPoliticianPath,
  getPoliticianFactCheckLanding,
} from "@/lib/data/factcheck-politician";
import type { FactCheckRating } from "@/types";
import { parsePageParam } from "@/lib/data/query-params";

export const revalidate = 300; // 5 minutes — CDN edge cache with ISR

interface PageProps {
  searchParams: Promise<{
    page?: string;
    source?: string;
    verdict?: string;
    politician?: string;
    search?: string;
    directOnly?: string;
  }>;
}

const FACTCHECK_FILTER_KEYS = ["source", "verdict", "search", "directOnly"] as const;

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const params = await searchParams;

  if (params.politician) {
    const name = await getPoliticianNameBySlug(params.politician);
    if (name) {
      // Same cached read as the landing itself: canonical on it only when it exists.
      const landing = await getPoliticianFactCheckLanding(params.politician);
      return filteredPoliticianViewMetadata(
        name,
        landing ? factCheckPoliticianPath(landing.author.slug) : null
      );
    }
  }

  return {
    title: "Fact-checks",
    description:
      "Vérification des déclarations des responsables politiques français. Fact-checks d'AFP Factuel, Les Décodeurs et autres sources reconnues.",
    // Weak facets and unresolved ?politician= slugs: noindex,follow,
    // canonical consolidates on the bare listing.
    ...listingRobotsMetadata(
      hasActiveListingFilter(params, [...FACTCHECK_FILTER_KEYS, "politician"])
    ),
    alternates: { canonical: "/factchecks" },
  };
}

const RATING_OPTIONS: FactCheckRating[] = [
  "FALSE",
  "MOSTLY_FALSE",
  "MISLEADING",
  "OUT_OF_CONTEXT",
  "HALF_TRUE",
  "MOSTLY_TRUE",
  "TRUE",
  "UNVERIFIABLE",
];

function groupCount(byRating: Record<string, number>, ratings: readonly string[]): number {
  return ratings.reduce((sum, r) => sum + (byRating[r] ?? 0), 0);
}

const chipLinkClass =
  "-my-3 -mr-3 inline-flex h-11 w-11 items-center justify-center rounded-full hover:text-destructive";

export default async function FactChecksPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const page = parsePageParam(params.page);
  const limit = 12;
  const source = params.source;
  const verdict = params.verdict;
  const politicianSlug = params.politician;
  const search = params.search;
  const directOnly = params.directOnly === "1";

  const [{ factChecks, total, totalPages }, stats, sources, politicianContext] = await Promise.all([
    getFactchecks({
      page,
      limit,
      source,
      verdict,
      politicianSlug,
      search,
      directOnly,
    }),
    getFactcheckStats(),
    getFactcheckSources(),
    politicianSlug ? getPoliticianFactcheckContext(politicianSlug) : Promise.resolve(null),
  ]);

  const buildUrl = (newParams: Record<string, string | undefined>) => {
    const current = new URLSearchParams();
    if (params.search) current.set("search", params.search);
    if (params.source) current.set("source", params.source);
    if (params.verdict) current.set("verdict", params.verdict);
    if (params.politician) current.set("politician", params.politician);
    if (params.directOnly) current.set("directOnly", params.directOnly);

    for (const [key, value] of Object.entries(newParams)) {
      if (value) {
        current.set(key, value);
      } else {
        current.delete(key);
      }
    }

    if (Object.keys(newParams).some((k) => k !== "page")) {
      current.delete("page");
    }

    const qs = current.toString();
    return `/factchecks${qs ? `?${qs}` : ""}`;
  };

  const hasFilter = Boolean(source || verdict || politicianSlug || search || directOnly);
  const isLanding = !hasFilter && page === 1;
  const totalLabel = stats.totalFactChecks.toLocaleString("fr-FR");
  const verdictLabel = verdict
    ? (VERDICT_GROUP_LABELS[verdict] ?? FACTCHECK_RATING_LABELS[verdict as FactCheckRating])
    : null;

  return (
    <>
      <CollectionPageJsonLd
        name="Fact-checks politiques"
        description="Vérification des déclarations des responsables politiques français. Fact-checks d'AFP Factuel, Les Décodeurs et autres sources reconnues."
        url="https://poligraph.fr/factchecks"
        numberOfItems={stats.totalFactChecks}
      />
      <RubriqueBandeau labelledBy="factchecks-titre" contentClassName="sm:py-6">
        <div className="flex flex-wrap items-end gap-6">
          <div className="min-w-0 flex-[1_1_32rem]">
            <BandeauSurtitre>Fact-checks</BandeauSurtitre>
            <h1
              id="factchecks-titre"
              className="font-display text-[22px] font-extrabold leading-tight tracking-tight sm:mt-3 sm:text-[34px]"
            >
              Fact-checks : ce qu{"'"}ils ont dit, ce que les rédactions ont vérifié
            </h1>
            <p className="mt-2.5 max-w-2xl text-sm text-white/85 sm:text-base">
              {totalLabel} déclarations de responsables politiques, vérifiées par {sources.length}{" "}
              rédactions reconnues. Chaque verdict appartient à la rédaction qui l{"'"}a rendu, pas
              à Poligraph.
            </p>
          </div>
          <div className="min-w-0 flex-[1_1_26rem] max-sm:hidden">
            <CorpusBar
              breakdown={{
                faux: groupCount(stats.byRating, VERDICT_GROUPS.faux),
                trompeur: groupCount(stats.byRating, VERDICT_GROUPS.trompeur),
                vrai: groupCount(stats.byRating, VERDICT_GROUPS.vrai),
                inverifiable: groupCount(stats.byRating, VERDICT_GROUPS.inverifiable),
              }}
            />
          </div>
        </div>
      </RubriqueBandeau>

      <div className="pb-8 sm:container sm:mx-auto sm:px-4 sm:pt-6">
        <div className="sr-only">
          <SeoIntro
            text={`${totalLabel} vérifications de déclarations politiques, issues de ${sources.length} médias partenaires reconnus.`}
          />
        </div>

        <FactChecksFilterBar
          currentFilters={{
            search: search || "",
            source: source || "",
            verdict: verdict || "",
            politician: politicianSlug || "",
            directOnly,
          }}
          sources={sources}
          politicianContext={politicianContext}
          defaultOpen={!isLanding}
        />

        <div className="mt-4 sm:mt-6">
          <ScaleFilter
            counts={stats.byRating}
            active={verdict}
            hrefFor={(v) => buildUrl({ verdict: v })}
          />
        </div>

        <div className="space-y-4 px-4 pt-5 sm:px-0 sm:pt-6">
          {/* Active filters */}
          {hasFilter && (
            <div className="flex flex-wrap items-center gap-2">
              {directOnly && (
                <Badge variant="secondary" className="gap-1">
                  Propos directs
                  <Link
                    href={buildUrl({ directOnly: undefined })}
                    aria-label="Retirer le filtre Propos directs"
                    className={chipLinkClass}
                  >
                    ×
                  </Link>
                </Badge>
              )}
              {search && (
                <Badge variant="secondary" className="gap-1">
                  Recherche : {search}
                  <Link
                    href={buildUrl({ search: undefined })}
                    aria-label="Retirer la recherche"
                    className={chipLinkClass}
                  >
                    ×
                  </Link>
                </Badge>
              )}
              {source && (
                <Badge variant="secondary" className="gap-1">
                  {source}
                  <Link
                    href={buildUrl({ source: undefined })}
                    aria-label={`Retirer le filtre ${source}`}
                    className={chipLinkClass}
                  >
                    ×
                  </Link>
                </Badge>
              )}
              {verdictLabel && (
                <Badge variant="secondary" className="gap-1">
                  {verdictLabel}
                  <Link
                    href={buildUrl({ verdict: undefined })}
                    aria-label={`Retirer le filtre ${verdictLabel}`}
                    className={chipLinkClass}
                  >
                    ×
                  </Link>
                </Badge>
              )}
              {politicianContext && (
                <Badge variant="secondary" className="gap-1">
                  {politicianContext.fullName}
                  <Link
                    href={buildUrl({ politician: undefined })}
                    aria-label={`Retirer le filtre ${politicianContext.fullName}`}
                    className={chipLinkClass}
                  >
                    ×
                  </Link>
                </Badge>
              )}
              <Link
                href="/factchecks"
                scroll={false}
                className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground"
              >
                Effacer tout
              </Link>
            </div>
          )}

          <details className="rounded-xl border bg-card">
            <summary className="flex min-h-11 cursor-pointer items-center rounded-xl px-4 text-sm font-medium hover:bg-muted">
              Comprendre les verdicts
            </summary>
            <div className="grid grid-cols-1 gap-3 px-4 pb-4 pt-2 sm:grid-cols-2">
              {RATING_OPTIONS.map((rating) => (
                <div key={rating} className="flex items-start gap-2">
                  <VerdictStamp rating={rating} />
                  <p className="text-xs text-muted-foreground">
                    {FACTCHECK_RATING_DESCRIPTIONS[rating]}
                  </p>
                </div>
              ))}
            </div>
          </details>

          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="font-display text-lg font-bold sm:text-xl">
              {isLanding
                ? "Dernières vérifications"
                : `${total.toLocaleString("fr-FR")} fact-check${total > 1 ? "s" : ""} trouvé${total > 1 ? "s" : ""}`}
            </h2>
            <p className="text-sm text-muted-foreground max-sm:hidden">
              Triées par date de publication de la rédaction
            </p>
          </div>

          {factChecks.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {factChecks.map((fc) => (
                <FactCheckCard
                  key={fc.id}
                  slug={fc.slug!}
                  claimText={fc.claimText}
                  claimant={fc.claimant}
                  verdictRating={fc.verdictRating}
                  source={fc.source}
                  publishedAt={fc.publishedAt}
                  mentions={fc.mentions}
                  highlightedSlug={politicianSlug}
                />
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-muted-foreground">
              <p>Aucun fact-check trouvé</p>
              {hasFilter && (
                <Link
                  href="/factchecks"
                  scroll={false}
                  className="mt-2 inline-flex min-h-11 items-center link-inline"
                >
                  Effacer les filtres
                </Link>
              )}
            </div>
          )}

          <SimplePagination
            page={page}
            totalPages={totalPages}
            buildUrl={(p) => buildUrl({ page: String(p) })}
          />

          <div className="flex flex-wrap gap-4 pt-2">
            {sources.length > 0 && (
              <section
                aria-labelledby="factchecks-sources-title"
                className="flex-[1_1_22rem] rounded-2xl border bg-card p-5 max-sm:hidden"
              >
                <h2 id="factchecks-sources-title" className="font-display text-lg font-bold">
                  Les rédactions
                </h2>
                <p className="mt-1 mb-3 text-sm text-muted-foreground">
                  Leurs vérifications nous parviennent au format ClaimReview, via l{"'"}API Google
                  Fact Check Tools.
                </p>
                <ul className="flex flex-wrap gap-2">
                  {sources.map((s) => (
                    <li key={s.name}>
                      <Link
                        href={buildUrl({ source: s.name })}
                        scroll={false}
                        prefetch={false}
                        className="inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {s.name}
                        <span className="tabular-nums text-muted-foreground">
                          {s.count.toLocaleString("fr-FR")}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Most-checked people. After the list, with the caveat: a count of fact-checks says
                nothing about their verdicts, and ahead of the results it read as a ranking. */}
            {stats.topPoliticians.length > 0 && !politicianSlug && (
              <section
                aria-labelledby="factchecks-top-title"
                className="flex-[1_1_22rem] border-t pt-5 sm:rounded-2xl sm:border sm:bg-card sm:p-5"
              >
                <h2 id="factchecks-top-title" className="font-display text-lg font-bold">
                  Personnes les plus souvent vérifiées
                </h2>
                <p className="mt-1 mb-3 text-sm text-muted-foreground">
                  Le nombre de vérifications ne dit rien des verdicts : une personne très exposée
                  est plus souvent vérifiée.
                </p>
                <ul className="flex flex-wrap gap-2">
                  {stats.topPoliticians.map((p) => (
                    <li key={p.slug}>
                      <Link
                        href={factCheckPoliticianPath(p.slug)}
                        prefetch={false}
                        className="inline-flex min-h-11 items-center rounded-full border px-4 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {p.fullName} ({Number(p.count).toLocaleString("fr-FR")})
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <p className="max-w-3xl border-t pt-4 text-sm leading-relaxed text-muted-foreground">
            Données agrégées via la{" "}
            <a
              href="https://toolbox.google.com/factcheck/explorer"
              target="_blank"
              rel="noopener noreferrer"
              className="text-link underline"
            >
              Google Fact Check Tools API
            </a>{" "}
            (standard ClaimReview). Les verdicts sont émis par les rédactions citées. Poligraph ne
            produit pas ses propres vérifications.
          </p>
          <p className="-mt-2 flex flex-wrap gap-x-4 text-sm font-bold">
            <Link href="/methodologie" className="inline-flex min-h-11 items-center text-link">
              Notre méthode
            </Link>
            <Link href="/signaler" className="inline-flex min-h-11 items-center text-link">
              Signaler une erreur
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
