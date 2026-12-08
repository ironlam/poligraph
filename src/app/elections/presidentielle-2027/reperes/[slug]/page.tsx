import { ActionLink } from "@/components/ui/ActionLink";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookMarked, ExternalLink, ListChecks, Tags } from "lucide-react";
import { ChapterHeading } from "@/components/ui/ChapterHeading";
import { ThemeIcon } from "@/components/ui/ThemeIcon";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { DefinedTermJsonLd } from "@/components/seo/JsonLd";
import { ChannelShorts } from "@/components/youtube/ChannelShorts";
import { readerGuidePage } from "@/config/measure-reader-guides";
import { SITE_URL } from "@/config/site";
import { getCensureSummary } from "@/lib/data/motions-de-censure";
import { getPresidentialReaderGuide } from "@/lib/data/presidential-reader-guides";
import {
  presidentialReaderGuidePath,
  presidentialReaderGuidesPath,
} from "@/lib/presidentielle/reader-guide-paths";
import { truncateAtWord } from "@/lib/presidentielle/measure-seo";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { formatDate } from "@/lib/utils";
import { CensureFigures, GuideRelatedLinks } from "./CensureFigures";
import { censureFiguresSentence } from "./censure-text";

export const revalidate = 86400;

// Empty on purpose: the guide slugs live in the database,
// so nothing is prerendered at build time. The mere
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

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const guide = await getPresidentialReaderGuide(PRESIDENTIELLE_2027_SLUG, slug);
  if (!guide) {
    return { title: "Repère indisponible", robots: { index: false, follow: true } };
  }
  const canonical = presidentialReaderGuidePath(guide.slug);
  const page = readerGuidePage(guide.slug);
  const lead = page.seoLead ?? guide.definition;
  const tail =
    page.dataBlock === "censure"
      ? censureFiguresSentence(await getCensureSummary())
      : "Retrouvez les mesures de la présidentielle 2027 qui emploient ce terme.";
  return {
    title: page.seoTitle ?? `${guide.label} : définition et mesures | Présidentielle 2027`,
    description: truncateAtWord(`${lead} ${tail}`, 155),
    robots: guide.indexable ? undefined : { index: false, follow: true },
    alternates: { canonical },
  };
}

export default async function PresidentialReaderGuidePage({ params }: PageProps) {
  const { slug } = await params;
  const guide = await getPresidentialReaderGuide(PRESIDENTIELLE_2027_SLUG, slug);
  if (!guide) notFound();

  const canonical = presidentialReaderGuidePath(guide.slug);
  const page = readerGuidePage(guide.slug);
  const censure = page.dataBlock === "censure" ? await getCensureSummary() : null;
  const groupedByCandidate = new Map<string, typeof guide.measures>();
  for (const measure of guide.measures) {
    const current = groupedByCandidate.get(measure.candidateSlug) ?? [];
    current.push(measure);
    groupedByCandidate.set(measure.candidateSlug, current);
  }

  return (
    <main className="pb-14">
      <DefinedTermJsonLd
        name={guide.label}
        description={guide.definition}
        alternateNames={guide.aliases}
        sourceUrl={guide.sourceUrl}
        url={`${SITE_URL}${canonical}`}
        termSetUrl={`${SITE_URL}${presidentialReaderGuidesPath()}`}
      />
      <Breadcrumb
        items={[
          { label: "Élections", href: "/elections" },
          { label: "Présidentielle 2027", href: "/elections/presidentielle-2027" },
          { label: "Repères", href: presidentialReaderGuidesPath() },
          { label: guide.label },
        ]}
      />

      <article className="container mx-auto max-w-6xl px-4">
        <header className="max-w-4xl border-b border-border pb-8 pt-3">
          <p className="flex items-center gap-2 text-sm font-bold text-primary">
            <BookMarked aria-hidden="true" className="h-[18px] w-[18px]" />
            Repère pour comprendre
          </p>
          <h1 className="mt-3 max-w-[28ch] font-display text-3xl font-extrabold leading-tight tracking-tight md:text-5xl">
            {guide.label}
          </h1>
          <p className="mt-5 max-w-[76ch] text-lg leading-relaxed text-foreground">
            {guide.definition}
          </p>
          {guide.aliases.length > 0 && (
            <p className="mt-4 text-sm text-muted-foreground">
              Aussi recherché sous : {guide.aliases.join(", ")}.
            </p>
          )}
          <a
            href={guide.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Consulter ${guide.sourceLabel}, source publiée par ${guide.sourcePublisher}, lien externe`}
            className="mt-4 inline-flex min-h-11 items-center gap-2 font-bold text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Source : {guide.sourcePublisher}
            <ExternalLink aria-hidden="true" className="h-4 w-4" />
          </a>
          <p className="text-xs text-muted-foreground">
            Définition vérifiée le {formatDate(guide.reviewedAt)}
          </p>
        </header>

        {censure && <CensureFigures summary={censure} />}
        {page.videos && (
          <ChannelShorts
            id="videos-title"
            title={page.videos.title}
            intro={page.videos.intro}
            shorts={page.videos.shorts}
          />
        )}
        <GuideRelatedLinks links={page.relatedLinks ?? []} />

        <section aria-labelledby="themes-title" className="border-b border-border py-8">
          <ChapterHeading icon={Tags} id="themes-title" title="Thèmes concernés" className="mt-0" />
          <ul className="mt-4 flex flex-wrap gap-2">
            {guide.themes.map((theme) => (
              <li key={theme.theme}>
                <Link
                  href={`/elections/presidentielle-2027/themes/${theme.slug}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-bold hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <ThemeIcon theme={theme.theme} className="text-primary" />
                  {theme.label} · {theme.measureCount}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="measures-title" className="py-8">
          <ChapterHeading
            icon={ListChecks}
            id="measures-title"
            title="Mesures qui mentionnent ce terme"
            className="mt-0"
          />
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            {guide.measures.length}{" "}
            {guide.measures.length === 1 ? "mesure publiée" : "mesures publiées"} par{" "}
            {guide.candidateCount} {guide.candidateCount === 1 ? "candidat" : "candidats"}. Ce
            regroupement décrit la présence du terme, sans évaluer les propositions.
          </p>
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            {[...groupedByCandidate.entries()].map(([candidateSlug, measures]) => {
              const candidate = measures[0]!;
              return (
                <section
                  key={candidateSlug}
                  className="rounded-2xl border border-border bg-card p-5"
                >
                  <h3 className="font-display text-xl font-bold">
                    <Link
                      href={`/elections/presidentielle-2027/candidats/${candidateSlug}`}
                      className="inline-flex min-h-11 items-center link-inline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      {candidate.candidateName}
                    </Link>
                  </h3>
                  {candidate.partyLabel && (
                    <p className="mt-1 text-sm text-muted-foreground">{candidate.partyLabel}</p>
                  )}
                  <ul className="mt-4 divide-y divide-border">
                    {measures.map((measure) => (
                      <li key={measure.slug} className="py-3 first:pt-0 last:pb-0">
                        <Link
                          href={`/elections/presidentielle-2027/mesures/${measure.slug}`}
                          className="inline-flex min-h-11 items-center leading-relaxed text-foreground underline decoration-border underline-offset-2 hover:text-primary hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          {measure.text}
                        </Link>
                        <Link
                          href={`/elections/presidentielle-2027/themes/${measure.themeSlug}`}
                          className="mt-1 block min-h-11 py-2 text-xs font-semibold text-muted-foreground-strong underline decoration-foreground/30 underline-offset-4 hover:text-link hover:decoration-current"
                        >
                          {measure.themeLabel}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </section>

        <footer className="border-t border-border pt-6">
          <ActionLink href={presidentialReaderGuidesPath()}>
            Voir tous les repères de la présidentielle 2027
          </ActionLink>
        </footer>
      </article>
    </main>
  );
}
