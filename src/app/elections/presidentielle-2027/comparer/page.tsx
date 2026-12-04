import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { getPresidentialComparison } from "@/lib/data/presidential-comparison";
import { cn, formatDate } from "@/lib/utils";
import { PresidentialHubNav } from "../_components/PresidentialHubNav";
import { ComparisonColumn } from "../_components/ComparisonColumn";
import { ComparisonForm } from "../_components/ComparisonForm";

const ELECTION_SLUG = "presidentielle-2027";
const COMPARISON_PATH = `/elections/${ELECTION_SLUG}/comparer`;
const SEARCH_PATH = `/elections/${ELECTION_SLUG}/recherche`;
const MAX_CANDIDATES = 3;
const PAGE_LINK_CLASS =
  "inline-flex min-h-11 items-center text-sm font-bold text-primary hover:underline";

export const revalidate = 86400;

export const metadata: Metadata = {
  title: "Comparer les programmes, présidentielle 2027",
  description:
    "Comparer côte à côte les mesures publiées des candidats à la présidentielle 2027, sujet par sujet et avec leurs sources.",
  alternates: { canonical: COMPARISON_PATH },
  robots: { index: false, follow: true },
};

type SearchParams = Record<string, string | string[] | undefined>;

function paramsAsArray(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function comparisonUrl({
  candidateSlugs,
  themeSlug,
  pages,
}: {
  candidateSlugs: string[];
  themeSlug: string;
  pages: Record<string, number>;
}): string {
  const params = new URLSearchParams();
  candidateSlugs.forEach((slug) => params.append("candidat", slug));
  params.set("theme", themeSlug);
  for (const [slug, page] of Object.entries(pages)) {
    if (page > 1 && candidateSlugs.includes(slug)) params.set(`page-${slug}`, String(page));
  }
  return `${COMPARISON_PATH}?${params.toString()}`;
}

export default async function PresidentialComparisonPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const rawParams = await searchParams;
  const requestedSlugs = paramsAsArray(rawParams.candidat);
  const candidatePages = Object.fromEntries(
    Object.entries(rawParams)
      .filter(([key]) => key.startsWith("page-"))
      .map(([key, value]) => [key.slice(5), Number.parseInt(firstParam(value) ?? "1", 10)])
  );
  const comparison = await getPresidentialComparison({
    electionSlug: ELECTION_SLUG,
    candidateSlugs: requestedSlugs,
    themeSlug: firstParam(rawParams.theme),
    subjectSlug: firstParam(rawParams.sujet)?.trim().slice(0, 100) || undefined,
    candidatePages,
  });
  if (comparison === null) notFound();

  const { selectedCandidates, selectedTheme, selectedSubject } = comparison;
  const selectedSlugs = selectedCandidates.map((candidate) => candidate.slug);
  const scopeLabel = selectedSubject?.label ?? selectedTheme?.label ?? null;
  const isReady = selectedSlugs.length >= 2 && scopeLabel !== null;
  const wasTruncated = new Set(requestedSlugs).size > MAX_CANDIDATES;
  // The wide view of the subject's theme, offered only when that theme is itself published.
  const widerTheme = comparison.themes.find((theme) => theme.code === selectedSubject?.theme);

  return (
    <main className="container mx-auto px-4 pb-16 pt-4">
      {/* From sm up: on a phone the hub tabs right below are the way back, and the lone back link
          pushed the page down. The breadcrumb JSON-LD is emitted at every width. */}
      <div className="max-sm:hidden">
        <Breadcrumb
          items={[
            { label: "Élections", href: "/elections" },
            { label: "Présidentielle 2027", href: `/elections/${ELECTION_SLUG}` },
            { label: "Comparer" },
          ]}
        />
      </div>
      <PresidentialHubNav active="compare" />

      <div className="mt-4 space-y-4 sm:mt-8 sm:space-y-8">
        <header className="max-w-3xl">
          {/* From sm up: on a phone the hub navigation right above already says it. */}
          <p className="text-sm font-bold uppercase tracking-widest text-brand max-sm:hidden">
            Présidentielle 2027
          </p>
          <h1 className="font-display text-xl font-extrabold leading-tight tracking-tight sm:mt-2 sm:text-3xl md:text-5xl">
            Comparer les mesures des candidats
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground-strong max-sm:hidden">
            Choisissez deux ou trois candidats et un sujet précis. Poligraph place côte à côte leurs
            mesures publiées sur ce sujet, sans note ni classement.
          </p>
          {/* The form below asks for the candidates and the subject: only the promise is kept. */}
          <p className="mt-1 text-xs text-muted-foreground-strong sm:hidden">
            Mesures publiées côte à côte, sans note ni classement.
          </p>
        </header>

        <details open={!isReady} className="group rounded-2xl border bg-card">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden md:px-6">
            <SlidersHorizontal aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
            <span className="font-display text-base font-bold">
              {isReady ? "Modifier la comparaison" : "Préparer la comparaison"}
            </span>
            {isReady && (
              <span className="hidden min-w-0 flex-1 truncate text-sm text-muted-foreground-strong md:block">
                {selectedCandidates.map((candidate) => candidate.name).join(", ")}, {scopeLabel}
              </span>
            )}
            <ChevronDown
              aria-hidden="true"
              className="ml-auto h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <ComparisonForm
            action={COMPARISON_PATH}
            candidates={comparison.candidateOptions}
            subjects={comparison.subjects}
            selectedCandidateSlugs={selectedSlugs}
            selectedSubjectSlug={selectedSubject?.slug ?? null}
            activeTheme={selectedTheme}
          />
        </details>

        {wasTruncated && (
          <p role="status" className="text-sm text-muted-foreground-strong">
            Une comparaison porte sur trois candidats au plus : seuls les trois premiers cochés dans
            la liste sont affichés.
          </p>
        )}

        {!isReady ? (
          <section className="rounded-2xl border border-dashed bg-muted/30 p-6 md:p-8">
            <h2 className="font-display text-xl font-bold">Préparer la comparaison</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground-strong">
              Cochez au moins deux candidats et choisissez un sujet. Un troisième candidat peut être
              ajouté pour élargir la lecture.
            </p>
          </section>
        ) : (
          <section aria-labelledby="comparison-results" className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
              <div>
                {/* No eyebrow when the subject carries its theme's name: it would say it twice. */}
                {selectedSubject === null && (
                  <p className="text-sm font-bold uppercase tracking-wide text-brand">Thématique</p>
                )}
                {selectedSubject !== null &&
                  selectedSubject.themeLabel !== selectedSubject.label && (
                    <p className="text-sm font-bold uppercase tracking-wide text-brand">
                      {selectedSubject.themeLabel}
                    </p>
                  )}
                <h2 id="comparison-results" className="font-display text-3xl font-extrabold">
                  {scopeLabel}
                </h2>
              </div>
              {comparison.lastReviewedAt && (
                <p className="text-xs text-muted-foreground-strong">
                  Dernière revue du corpus le {formatDate(comparison.lastReviewedAt)}
                </p>
              )}
            </div>

            <div
              className={cn(
                "grid items-start gap-4",
                selectedCandidates.length === 2 ? "lg:grid-cols-2" : "lg:grid-cols-2 xl:grid-cols-3"
              )}
            >
              {selectedSubject !== null &&
                selectedCandidates.map((candidate) => (
                  <ComparisonColumn
                    key={candidate.candidacyId}
                    candidate={candidate}
                    summary={
                      candidate.totalMeasures > candidate.measures.length
                        ? `${plural(candidate.totalMeasures, "mesure", "mesures")} sur ce sujet, ${plural(candidate.measures.length, "affichée", "affichées")}`
                        : `${plural(candidate.totalMeasures, "mesure", "mesures")} sur ce sujet`
                    }
                    emptyScope="ce sujet"
                    showSubtopics={false}
                    footer={
                      candidate.totalMeasures > candidate.measures.length && (
                        <div className="border-t border-border px-4 md:px-5">
                          <Link
                            href={{
                              pathname: SEARCH_PATH,
                              query: {
                                "sous-theme": selectedSubject.slug,
                                candidat: candidate.slug,
                              },
                            }}
                            prefetch={false}
                            className={PAGE_LINK_CLASS}
                          >
                            Voir les {candidate.totalMeasures} mesures de {candidate.name}
                          </Link>
                        </div>
                      )
                    }
                  />
                ))}
              {selectedTheme !== null &&
                selectedCandidates.map((candidate) => (
                  <ComparisonColumn
                    key={candidate.candidacyId}
                    candidate={candidate}
                    summary={
                      candidate.totalPages > 1
                        ? `${plural(candidate.totalMeasures, "mesure", "mesures")}, page ${candidate.page} sur ${candidate.totalPages}`
                        : plural(candidate.totalMeasures, "mesure", "mesures")
                    }
                    emptyScope="cette thématique"
                    showSubtopics
                    footer={
                      candidate.totalPages > 1 && (
                        <nav
                          aria-label={`Pagination des mesures de ${candidate.name}`}
                          className="flex items-center justify-between gap-3 border-t border-border p-4"
                        >
                          {candidate.page > 1 ? (
                            <Link
                              href={comparisonUrl({
                                candidateSlugs: selectedSlugs,
                                themeSlug: selectedTheme.slug,
                                pages: { ...candidatePages, [candidate.slug]: candidate.page - 1 },
                              })}
                              prefetch={false}
                              scroll={false}
                              className={PAGE_LINK_CLASS}
                            >
                              Précédentes
                            </Link>
                          ) : (
                            <span />
                          )}
                          {candidate.page < candidate.totalPages && (
                            <Link
                              href={comparisonUrl({
                                candidateSlugs: selectedSlugs,
                                themeSlug: selectedTheme.slug,
                                pages: { ...candidatePages, [candidate.slug]: candidate.page + 1 },
                              })}
                              prefetch={false}
                              scroll={false}
                              className={PAGE_LINK_CLASS}
                            >
                              Suivantes
                            </Link>
                          )}
                        </nav>
                      )
                    }
                  />
                ))}
            </div>

            {selectedSubject !== null && widerTheme && (
              <p>
                <Link
                  href={comparisonUrl({
                    candidateSlugs: selectedSlugs,
                    themeSlug: widerTheme.slug,
                    pages: {},
                  })}
                  prefetch={false}
                  className={PAGE_LINK_CLASS}
                >
                  Élargir à toutes les mesures du thème {widerTheme.label}
                </Link>
              </p>
            )}

            <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground-strong">
              {selectedSubject !== null &&
                "Chaque colonne montre trois mesures au plus, retenues par la même règle pour toutes les candidatures : les mesures chiffrées d'abord, puis celles adossées à un programme ou à des propositions publiées, puis les plus récemment sourcées. Seules les mesures que Poligraph a rattachées à ce sujet apparaissent. "}
              Cette vue compare le corpus publié par Poligraph. Une absence indique que nous
              n&apos;avons pas encore trouvé ou traité de mesure correspondante, pas que la
              candidature ne propose rien.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
