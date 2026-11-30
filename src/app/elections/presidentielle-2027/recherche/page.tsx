import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ChevronDown } from "lucide-react";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { SimplePagination } from "@/components/ui/SimplePagination";
import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import {
  CANDIDACY_STATUS_LABELS,
  MEASURE_SOURCE_KIND_LABELS,
  THEME_CATEGORY_LABELS,
} from "@/config/labels";
import { searchPresidentialCorpus } from "@/lib/presidentielle/corpus-search";
import { PRESIDENTIELLE_2027_SLUG, themeToSlug } from "@/lib/presidentielle/themes";
import { SubtopicCandidateFilter } from "../_components/SubtopicCandidateFilter";

const PAGE_PATH = "/elections/presidentielle-2027/recherche";

type SearchParams = {
  q?: string | string[];
  "sous-theme"?: string | string[];
  candidat?: string | string[];
  page?: string | string[];
  limite?: string | string[];
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseSearchParams(params: SearchParams) {
  const parsedPage = Number.parseInt(first(params.page) ?? "1", 10);
  return {
    isRateLimited: first(params.limite) === "1",
    query: first(params.q)?.trim().slice(0, 200) ?? "",
    subtopicSlug: first(params["sous-theme"])?.trim().slice(0, 100) || undefined,
    candidateSlug: first(params.candidat)?.trim().slice(0, 100) || undefined,
    page: Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1,
  };
}

// Primitive arguments so generateMetadata and the page share one read per request.
const loadCorpus = cache(
  (
    query: string,
    subtopicSlug: string | undefined,
    candidateSlug: string | undefined,
    page: number
  ) =>
    searchPresidentialCorpus(PRESIDENTIELLE_2027_SLUG, query, 50, {
      subtopicSlug,
      candidateSlug: subtopicSlug ? candidateSlug : undefined,
      page,
      strategy: subtopicSlug ? "lexical" : "hybrid",
    })
);

function subtopicHref(subtopicSlug: string, candidateSlug?: string | null, page = 1): string {
  const search = new URLSearchParams({ "sous-theme": subtopicSlug });
  if (candidateSlug) search.set("candidat", candidateSlug);
  if (page > 1) search.set("page", String(page));
  return `${PAGE_PATH}?${search.toString()}`;
}

const BASE_METADATA: Metadata = {
  title: "Recherche dans le corpus présidentielle 2027",
  description: "Rechercher les personnalités suivies et les mesures publiques du corpus 2027.",
  // Every variant (query, subtopic, candidate filter) stays out of the index and points at the
  // bare search page: see the indexation doctrine in AGENTS.md.
  robots: { index: false, follow: true },
  alternates: { canonical: PAGE_PATH },
};

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const { isRateLimited, subtopicSlug, candidateSlug, page } = parseSearchParams(
    await searchParams
  );
  // A free-text search keeps the generic title: naming it would cost a second retrieval call.
  if (isRateLimited || !subtopicSlug) return BASE_METADATA;
  const filter = (await loadCorpus("", subtopicSlug, candidateSlug, page))?.filter;
  if (!filter) return BASE_METADATA;
  return {
    ...BASE_METADATA,
    title: filter.candidate
      ? `${filter.label} : mesures de ${filter.candidate.name}, présidentielle 2027`
      : `${filter.label} : mesures des candidats à la présidentielle 2027`,
    description: `Les mesures publiées sur le sous-thème « ${filter.label} » (${THEME_CATEGORY_LABELS[filter.theme]}), classées par candidat et reliées à leur source.`,
  };
}

function CorpusSearchForm({ query, compact = false }: { query: string; compact?: boolean }) {
  return (
    <section
      aria-labelledby="full-corpus-search-title"
      className={compact ? "border-t border-border pt-6" : "mt-6"}
    >
      <h2 id="full-corpus-search-title" className="font-display text-xl font-extrabold">
        {compact ? "Rechercher autre chose" : "Rechercher dans le corpus"}
      </h2>
      <form role="search" className="mt-3" action={PAGE_PATH}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="full-corpus-query"
            name="q"
            type="search"
            aria-label="Rechercher une mesure, un thème ou un candidat"
            defaultValue={query}
            placeholder="Posez une question ou saisissez un sujet…"
            aria-describedby="full-corpus-ai-notice"
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-border bg-card px-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          />
          <button
            type="submit"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-5 font-bold text-primary-foreground hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Rechercher
          </button>
        </div>
      </form>
      <details id="full-corpus-ai-notice" className="mt-2 text-sm text-muted-foreground">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary hover:underline">
          Comment fonctionne la recherche ?
        </summary>
        <p className="max-w-3xl pb-2 leading-relaxed">
          Le texte saisi peut être transmis à Mistral AI pour retrouver et ordonner les résultats
          par proximité textuelle. Ce classement porte sur la pertinence des résultats, jamais sur
          les candidats ou leurs propositions. L’IA ne rédige pas la réponse.{" "}
          <Link href="/sources#intelligence-artificielle">En savoir plus</Link>
        </p>
      </details>
    </section>
  );
}

type CorpusMeasure = NonNullable<
  Awaited<ReturnType<typeof searchPresidentialCorpus>>
>["measures"][number];

/**
 * The candidate leads and the measure reads as body text: with dozens of measures per subtopic,
 * a bold large measure filled the phone screen and hid who proposes what.
 */
function CandidateMeasureGroups({
  candidates,
  level,
}: {
  candidates: Map<string, CorpusMeasure[]>;
  level: 2 | 4;
}) {
  const Heading = level === 2 ? "h2" : "h4";
  return (
    <div className="space-y-6">
      {[...candidates].map(([candidate, measures]) => {
        const candidateSlug = measures[0]?.candidateSlug;
        return (
          <div key={candidate}>
            <Heading className="flex items-center justify-between gap-3 border-b border-border pb-1">
              {candidateSlug ? (
                <Link
                  href={`/elections/presidentielle-2027/candidats/${candidateSlug}`}
                  prefetch={false}
                  className="inline-flex min-h-11 items-center text-lg font-bold text-foreground hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {candidate}
                </Link>
              ) : (
                <span className="text-lg font-bold">{candidate}</span>
              )}
              <span className="shrink-0 text-sm font-normal text-muted-foreground">
                {measures.length} mesure{measures.length > 1 ? "s" : ""}
              </span>
            </Heading>
            <ul className="mt-3 space-y-2">
              {measures.map((measure) => {
                const source = measure.sourceLabel
                  ? MEASURE_SOURCE_KIND_LABELS[measure.sourceLabel]
                  : "Source de la mesure";
                return (
                  <li key={measure.id}>
                    <article className="rounded-xl border border-border bg-card px-4 py-2">
                      <Link
                        href={measure.url}
                        prefetch={false}
                        className="flex min-h-11 max-w-[75ch] items-center text-base font-medium leading-6 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        {measure.text}
                      </Link>
                      {measure.sourceUrl && (
                        <a
                          href={measure.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${source}, ouvrir dans un nouvel onglet`}
                          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-2"
                        >
                          {source}
                        </a>
                      )}
                    </article>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export default async function PresidentialSearchPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { isRateLimited, query, subtopicSlug, candidateSlug, page } = parseSearchParams(
    await searchParams
  );
  const result = isRateLimited ? null : await loadCorpus(query, subtopicSlug, candidateSlug, page);
  const hasResults = result !== null && result.total > 0;
  const hasSearch = query.length >= 2 || subtopicSlug !== undefined;
  const resultLabel = result?.query || query;
  const isSubtopicBrowse = subtopicSlug !== undefined;
  const subtopicFilter = result?.filter?.type === "subtopic" ? result.filter : null;
  const measuresByThemeAndCandidate = new Map<
    NonNullable<typeof result>["measures"][number]["theme"],
    Map<string, NonNullable<typeof result>["measures"]>
  >();
  for (const measure of result?.measures ?? []) {
    const candidates = measuresByThemeAndCandidate.get(measure.theme) ?? new Map();
    const measures = candidates.get(measure.candidateName) ?? [];
    measures.push(measure);
    candidates.set(measure.candidateName, measures);
    measuresByThemeAndCandidate.set(measure.theme, candidates);
  }
  const comparisonCandidates = [
    ...new Map(
      [
        ...(result?.candidacies ?? []).map((candidacy) => ({
          candidateSlug: candidacy.slug,
          candidateName: candidacy.name,
        })),
        ...(result?.measures ?? []).flatMap((measure) =>
          measure.candidateSlug
            ? [{ candidateSlug: measure.candidateSlug, candidateName: measure.candidateName }]
            : []
        ),
      ].map((candidate) => [candidate.candidateSlug, candidate] as const)
    ).values(),
  ].slice(0, 2);
  const comparisonParams = new URLSearchParams();
  for (const measure of comparisonCandidates) {
    comparisonParams.append("candidat", measure.candidateSlug);
  }
  if (measuresByThemeAndCandidate.size === 1) {
    const [theme] = new Set((result?.measures ?? []).map((measure) => measure.theme));
    if (theme) comparisonParams.set("theme", themeToSlug(theme));
  }

  const activeCandidate = subtopicFilter?.candidate ?? null;

  return (
    <main className="container mx-auto px-4 pb-12 pt-4">
      {subtopicFilter ? (
        // The trail is the one way back: below sm it shows its parent step only, the theme by
        // name. A separate "back to the theme" link and a "in <theme>" line said it twice more.
        // The negative margin cancels the trail's own gutter inside this padded container.
        <div className="max-sm:-mx-4">
          <Breadcrumb
            items={[
              { label: "Élections", href: "/elections" },
              { label: "Présidentielle 2027", href: "/elections/presidentielle-2027" },
              { label: "Thématiques", href: "/elections/presidentielle-2027/themes" },
              {
                label: THEME_CATEGORY_LABELS[subtopicFilter.theme],
                href: `/elections/presidentielle-2027/themes/${themeToSlug(subtopicFilter.theme)}`,
              },
              { label: subtopicFilter.label },
            ]}
          />
        </div>
      ) : (
        // From sm up: on a phone the back link right below already leads to the hub. The
        // breadcrumb JSON-LD is emitted at every width.
        <div className="max-sm:hidden">
          <Breadcrumb
            items={[
              { label: "Élections", href: "/elections" },
              { label: "Présidentielle 2027", href: "/elections/presidentielle-2027" },
              { label: "Recherche" },
            ]}
          />
        </div>
      )}
      <div className="mx-auto max-w-4xl">
        {!subtopicFilter && (
          <Link
            href="/elections/presidentielle-2027"
            className="mb-6 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-bold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Retour au hub
          </Link>
        )}
        <header>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {isRateLimited
              ? "Recherche momentanément indisponible"
              : isSubtopicBrowse
                ? subtopicFilter
                  ? `Mesures sur « ${subtopicFilter.label} »`
                  : "Sous-thème introuvable"
                : query.length >= 2
                  ? `Résultats pour « ${resultLabel} »`
                  : "Rechercher dans les programmes 2027"}
          </h1>
          {subtopicFilter && result && result.total > 0 && (
            <p className="mt-2 text-base text-muted-foreground" role="status" aria-live="polite">
              {result.total} mesure{result.total === 1 ? "" : "s"}
              {activeCandidate
                ? ` de ${activeCandidate.name} sur ${subtopicFilter.subtopicTotal}`
                : ` de ${subtopicFilter.candidates.length} candidat${
                    subtopicFilter.candidates.length === 1 ? "" : "s"
                  }`}
            </p>
          )}
        </header>

        {subtopicFilter && subtopicFilter.candidates.length > 1 && (
          <nav aria-label="Filtrer par candidat" className="mt-4">
            {/* Closed by default: one line, so the first measure stays on the first phone screen. */}
            <details className="group rounded-xl border border-border bg-card">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                <span>
                  Filtrer par candidat
                  <span className="font-normal text-muted-foreground">
                    {" · "}
                    {activeCandidate?.name ?? "Tous"}
                  </span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                />
              </summary>
              <SubtopicCandidateFilter
                items={subtopicFilter.candidates.map((candidate) => ({
                  ...candidate,
                  href: subtopicHref(subtopicFilter.slug, candidate.slug),
                }))}
                allHref={subtopicHref(subtopicFilter.slug)}
                allCount={subtopicFilter.subtopicTotal}
                activeSlug={activeCandidate?.slug ?? null}
              />
            </details>
            {activeCandidate && (
              <Link
                href={subtopicHref(subtopicFilter.slug)}
                prefetch={false}
                className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Voir les {subtopicFilter.subtopicTotal} mesures de tous les candidats
              </Link>
            )}
          </nav>
        )}

        {!isSubtopicBrowse && <CorpusSearchForm query={query} />}

        {isRateLimited ? (
          <section role="alert" className="mt-10 rounded-2xl border border-border bg-card p-6">
            <h2 className="font-display text-2xl font-extrabold">
              Trop de recherches ont été lancées en peu de temps
            </h2>
            <p className="mt-3 text-muted-foreground">
              Patientez une minute, puis relancez votre recherche. Cette limite protège la
              disponibilité du service pour tous.
            </p>
          </section>
        ) : !hasSearch ? (
          <p className="mt-10 text-muted-foreground">
            Saisissez au moins deux caractères pour rechercher dans le corpus public.
          </p>
        ) : !hasResults ? (
          <section className="mt-10 rounded-2xl border border-border bg-card p-6">
            <h2 className="font-display text-2xl font-extrabold">
              {subtopicSlug
                ? "Aucune mesure publiée dans ce sous-thème"
                : `Aucun résultat pour « ${resultLabel} »`}
            </h2>
            <p className="mt-3 text-muted-foreground">
              Le corpus public de Poligraph ne contient, à ce jour, aucune mesure publiée ni
              personnalité suivie correspondant à cette recherche. Cette absence ne prouve pas qu
              {"'"}une proposition n{"'"}existe pas : elle dit ce que notre corpus contient.
            </p>
          </section>
        ) : (
          <div className="mt-6 space-y-8">
            {!isSubtopicBrowse && (
              <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
                {result.total} résultat{result.total > 1 ? "s" : ""} dans le corpus public
              </p>
            )}
            {result.subjects.length > 0 && (
              <section aria-labelledby="full-subjects-title">
                <h2
                  id="full-subjects-title"
                  className="font-display text-2xl font-extrabold tracking-tight"
                >
                  Thématiques
                </h2>
                <ul className="mt-4 space-y-3">
                  {result.subjects.map((subject) => (
                    <li key={subject.theme}>
                      <Link
                        href={subject.url}
                        prefetch={false}
                        className="flex min-h-16 items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5 hover:border-primary/50 hover:bg-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <span>
                          <span className="block text-lg font-bold">{subject.label}</span>
                          <span className="mt-1 block text-sm text-muted-foreground">
                            Thème du corpus 2027
                          </span>
                        </span>
                        <ArrowRight aria-hidden="true" className="h-5 w-5 shrink-0" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {result.candidacies.length > 0 && (
              <section aria-labelledby="full-candidacies-title">
                <h2
                  id="full-candidacies-title"
                  className="font-display text-2xl font-extrabold tracking-tight"
                >
                  Personnalités suivies
                </h2>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {result.candidacies.map((candidacy) => (
                    <li key={candidacy.id}>
                      <Link
                        href={candidacy.url}
                        prefetch={false}
                        className="flex min-h-20 items-center gap-4 rounded-2xl border border-border bg-card p-4 hover:border-primary/50 hover:bg-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <PoliticianAvatar
                          photoUrl={candidacy.photoUrl}
                          blobPhotoUrl={candidacy.blobPhotoUrl}
                          fullName={candidacy.name}
                          size="md"
                        />
                        <span className="min-w-0">
                          <span className="block font-bold">{candidacy.name}</span>
                          <span className="block text-sm text-muted-foreground">
                            {CANDIDACY_STATUS_LABELS[candidacy.status]}
                            {candidacy.party ? " · " + candidacy.party : ""}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {result.measures.length > 0 &&
              (isSubtopicBrowse ? (
                // A subtopic page lists measures and nothing else, under one theme the trail
                // already names: a "Mesures" title and a theme title only delayed the candidate
                // name, the one comparison key. Candidates are the h2 right under the h1.
                [...measuresByThemeAndCandidate].map(([theme, candidates]) => (
                  <CandidateMeasureGroups key={theme} candidates={candidates} level={2} />
                ))
              ) : (
                <section aria-labelledby="full-measures-title">
                  <h2
                    id="full-measures-title"
                    className="font-display text-2xl font-extrabold tracking-tight"
                  >
                    Mesures
                  </h2>
                  <div className="mt-5 space-y-8">
                    {[...measuresByThemeAndCandidate].map(([theme, candidates]) => (
                      <section key={theme} aria-labelledby={`theme-${theme}`}>
                        <h3 id={`theme-${theme}`} className="text-xl font-bold">
                          {THEME_CATEGORY_LABELS[theme]}
                        </h3>
                        <div className="mt-4">
                          <CandidateMeasureGroups candidates={candidates} level={4} />
                        </div>
                      </section>
                    ))}
                  </div>
                </section>
              ))}
            {comparisonCandidates.length === 2 && (
              <aside className="rounded-2xl border border-border bg-card p-6">
                <h2 className="font-display text-2xl font-extrabold">Poursuivre la comparaison</h2>
                <p className="mt-2 text-muted-foreground">
                  Placez côte à côte les mesures de {comparisonCandidates[0]!.candidateName} et de{" "}
                  {comparisonCandidates[1]!.candidateName}
                  {measuresByThemeAndCandidate.size === 1 ? " sur ce thème" : ""}.
                </p>
                <Link
                  href={`/elections/presidentielle-2027/comparer?${comparisonParams.toString()}`}
                  className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-bold text-primary-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Comparer ces candidats
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Link>
              </aside>
            )}
            {subtopicFilter && result.page && result.totalPages && (
              <SimplePagination
                page={result.page}
                totalPages={result.totalPages}
                buildUrl={(targetPage) =>
                  subtopicHref(subtopicFilter.slug, activeCandidate?.slug, targetPage)
                }
              />
            )}
          </div>
        )}
        {isSubtopicBrowse && <CorpusSearchForm query="" compact />}
      </div>
    </main>
  );
}
