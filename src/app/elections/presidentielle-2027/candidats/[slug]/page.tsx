import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ChevronDown, ExternalLink, UserRound } from "lucide-react";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { SupportAppeal } from "@/components/donation/SupportAppeal";
import { ShareBar } from "@/components/ui/ShareBar";
import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import { PhotoCredit } from "@/components/politicians/PhotoCredit";
import { getPoliticianPhotoCredit } from "@/lib/data/politician-photo-credit";
import { CandidateShareSheet } from "@/components/share/CandidateShareSheet";
import { PersonJsonLd } from "@/components/seo/JsonLd";
import { candidacyRoleLabel } from "@/config/labels";
import { hasPublishedProgramme, isFicheCandidatPublishable } from "@/config/publication-gates";
import { SITE_URL } from "@/config/site";
// The precomputed profile document, the read /politiques/[slug] serves: one row instead of the
// identity tree, and the same cache entry as the fiche (same function, same argument). Its identity
// carries every field this page uses, under the same public predicates. Tagged `politician:<slug>`
// only, like the fiche: the global `politicians` tag no longer marks it stale, the document refresh
// does.
import { getPoliticianProfile } from "@/lib/data/politician-profile";
import {
  getCandidateFicheDetail,
  getPoliticianPresidentialCandidacy,
} from "@/lib/data/politician-candidacy";
import { getRendezVousCandidat } from "@/lib/data/candidate-rendez-vous";
import { getPresidentialReaderGuideIndex } from "@/lib/data/presidential-reader-guides";
import { getThemesIndex } from "@/lib/data/themes-index";
import { normalizeImageUrl } from "@/lib/utils";
import {
  selectCandidateReaderGuides,
  selectComparableThemes,
} from "@/lib/presidentielle/candidate-fiche-links";
import { CandidacyStatusBadge } from "../../_components/CandidacyStatusBadge";
import { PartyLogo } from "../../_components/PartyLogo";
import { CandidacyBackBar } from "./_components/CandidacyBackBar";
import { CandidateBudgetVotes } from "./_components/CandidateBudgetVotes";
import { CandidateFactChecksSection } from "./_components/CandidateFactChecks";
import { CandidatePublicationsSection } from "./_components/CandidatePublications";
import { RendezVousPublics } from "@/components/rendez-vous/RendezVousPublics";
import {
  CandidateTransparency,
  CandidateReaderGuides,
  CandidateRecentVotes,
  CandidateStats,
  CandidateSynthesis,
  CandidateThemeSpread,
  CandidateThemes,
} from "./_components/CandidateFicheBlocks";
import { candidateDescription, candidateTitle } from "@/lib/seo/candidate-description";
import { openGraph, SEGMENT_IMAGE_FILE } from "@/lib/seo/open-graph";

/**
 * Candidate fiche for the presidential hub. `[slug]` is the POLITICIAN slug, consistent with
 * `politicianSlug` everywhere in the hub data layer and with the link the notice emits.
 *
 * Without a sourced candidacy at all the route redirects to `/politiques/[slug]`: there is nothing to
 * say here, and a redirect leaves no orphan page to maintain and no URL to de-index later.
 *
 * With one, the page is published and indexable whatever its programme (arbitrated 2026-10-01, see
 * `@/config/publication-gates`). `hasProgramme` then decides what fills it: the measures and their
 * counters, or the block naming OUR gap. The synthesis sits outside that choice, because it
 * summarises the record and the record exists before any measure does.
 */

export const revalidate = 86400;

/**
 * One place for the fiche path. The canonical, the share link and the link the OG card is attached
 * to are the same URL, and a reader who copies the address bar must land on what they shared.
 */
function fichePath(slug: string): string {
  return `/elections/presidentielle-2027/candidats/${slug}`;
}

function plural(count: number, one: string, many: string): string {
  if (count > 1) return many;
  return one;
}

/**
 * No pre-generation. The publishable population changes with EDITORIAL WRITES, not with deployments:
 * pre-generating at build time would freeze a list that a publication invalidates hours later, and
 * would make a fiche's going live depend on a redeploy. Fiches are therefore generated on demand
 * under ISR, and this reasoning survives the first publication.
 */
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return [];
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const politician = (await getPoliticianProfile(slug))?.identity ?? null;
  if (!politician) return { robots: { index: false, follow: true } };

  const candidacy = await getPoliticianPresidentialCandidacy(politician.id);
  // `getPoliticianPresidentialCandidacy` already filters on status and both source fields, so a
  // non-null row IS a sourced candidacy. Passed explicitly rather than assumed: the predicate is
  // what the policy is read from, and a reader should not have to chase the where clause for it.
  const publishable = candidacy !== null && isFicheCandidatPublishable({ statusSourced: true });

  // The root layout's template appends " | Poligraph" to `title`; the share titles are not
  // templated, so they carry the suffix themselves.
  // "programme" only when the fiche shows one: searches are "programme <nom> 2027", and promising a
  // programme on a fiche that states we have not processed it yet would be a false snippet.
  const hasProgramme =
    candidacy !== null &&
    hasPublishedProgramme({
      verifiedMeasuresWithPrimarySource: candidacy.primarySourceMeasureCount,
    });
  // A count in the title answers the search before the click, as on `/candidats`.
  const title = candidacy
    ? candidateTitle(politician.fullName, {
        status: candidacy.status,
        hasProgramme,
        measureCount: candidacy.publishedMeasureCount,
      })
    : `${politician.fullName}, candidature à la présidentielle 2027`;
  const shareTitle = `${title} | Poligraph`;
  const description = candidacy
    ? candidateDescription(politician.fullName, {
        measureCount: candidacy.publishedMeasureCount,
        themesCoveredCount: candidacy.themesCoveredCount,
        topThemes: candidacy.topThemes,
        status: candidacy.status,
        partyLabel: candidacy.partyLabel,
        declaredAt: candidacy.declaredAt,
        programmeIdentified: candidacy.programmeIdentified,
        currentRole: politician.mandates.find((m) => m.isCurrent)?.title ?? null,
      })
    : undefined;

  return {
    title,
    description,
    // Only a person with no sourced candidacy stays out of search here, and that page redirects
    // anyway. `follow: true` so the links out of it keep their value.
    robots: publishable ? undefined : { index: false, follow: true },
    alternates: { canonical: fichePath(slug) },
    // A pasted link must show the fiche, not the tab title a platform guesses from the document.
    // No `images` here: the `opengraph-image` route beside this file already provides the card, and
    // naming a second image would let the two drift. `summary_large_image` is what that 1200x630
    // card is drawn for, and X falls back to `og:image` since we ship no `twitter-image` route.
    openGraph: openGraph({
      title: shareTitle,
      description,
      type: "profile",
      url: fichePath(slug),
      images: SEGMENT_IMAGE_FILE,
    }),
    twitter: { card: "summary_large_image", title: shareTitle, description },
  };
}

export default async function CandidateFichePage({ params }: PageProps) {
  const { slug } = await params;
  const politician = (await getPoliticianProfile(slug))?.identity ?? null;
  if (!politician) notFound();

  const candidacy = await getPoliticianPresidentialCandidacy(politician.id);

  if (!candidacy) {
    redirect(`/politiques/${slug}`);
  }

  // No `publishable` here: the redirect above is the gate. Past it the candidacy is sourced, so the
  // fiche is open, and the only remaining question is what fills it.
  const hasProgramme = hasPublishedProgramme({
    verifiedMeasuresWithPrimarySource: candidacy.primarySourceMeasureCount,
  });

  // Started before the programme reads and awaited after them: the two do not wait on each other.
  const rendezVousPromise = getRendezVousCandidat(candidacy.candidacyId);

  // The two indexes are the ones the sitemap and the target pages read, so a link from the fiche
  // appears exactly when its target is indexable.
  const [detail, themesIndex, readerGuideIndex] = hasProgramme
    ? await Promise.all([
        getCandidateFicheDetail(candidacy.candidacyId, politician.id),
        getThemesIndex(candidacy.electionSlug),
        getPresidentialReaderGuideIndex(candidacy.electionSlug),
      ])
    : [null, null, []];
  const rendezVous = await rendezVousPromise;
  const photoCredit = await getPoliticianPhotoCredit(politician.id, politician.slug);

  const shareData = {
    title: politician.fullName,
    // Name, election, party: the three facts that stay true. Deliberately no candidacy
    // status and no measure count, for the reason the OG card states at length. A post
    // outlives the day it was written, and a withdrawn candidacy shared as "annoncée"
    // cannot be corrected once it is out.
    text: `${politician.fullName}, ${candidacy.electionShortTitle}${candidacy.partyLabel ? ` (${candidacy.partyLabel})` : ""} : ses mesures et leurs sources sur Poligraph`,
    url: `${SITE_URL}${fichePath(slug)}`,
  };
  // Counters for the image a reader makes from the sheet. Unlike the text above and the OG card,
  // that image prints the day it was drawn, so a count on it is a dated statement, not a stale one.
  // The status stays off it all the same.
  const cardStats = [
    {
      value: candidacy.publishedMeasureCount,
      label: plural(candidacy.publishedMeasureCount, "mesure publiée", "mesures publiées"),
    },
    {
      value: candidacy.themesCoveredCount,
      label: plural(candidacy.themesCoveredCount, "thème couvert", "thèmes couverts"),
    },
    {
      value: detail?.mandateCount ?? 0,
      label: plural(detail?.mandateCount ?? 0, "mandat exercé", "mandats exercés"),
    },
    {
      value: politician.declarations.length,
      label: plural(politician.declarations.length, "déclaration HATVP", "déclarations HATVP"),
    },
  ];

  return (
    <>
      <PersonJsonLd
        name={politician.fullName}
        givenName={politician.firstName}
        familyName={politician.lastName}
        affiliation={candidacy.partyLabel ?? undefined}
        image={politician.blobPhotoUrl ?? politician.photoUrl ?? undefined}
        url={`${SITE_URL}${fichePath(slug)}`}
      />
      {/* Sharing a fiche is the same gesture as sharing any other Poligraph page, so it is the same
          bar, with the same platforms and the same copy control. It used to be held back on a fiche
          without measures, because spreading a page we kept out of search contradicted that policy.
          The fiche is indexed now, so the reason is gone with it. */}
      <ShareBar data={shareData} />
      <CandidacyBackBar electionSlug={candidacy.electionSlug} />
      {/* The mobile share bar is fixed to the bottom of the viewport, so the last control of the
          page needs room to clear it. The extra padding goes away at `2xl`, where that bar becomes
          the vertical one on the left. */}
      <div className="container mx-auto space-y-8 px-4 pb-24 pt-4 2xl:pb-8">
        {/* From sm up: on a phone the sticky bar right above is the way back to the list. The breadcrumb JSON-LD is emitted at every width. */}
        <div className="max-sm:hidden">
          <Breadcrumb
            items={[
              { label: "Élections", href: "/elections" },
              { label: "Présidentielle 2027", href: `/elections/${candidacy.electionSlug}` },
              { label: politician.fullName },
            ]}
          />
        </div>

        <header className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-5 gap-y-3 sm:grid-cols-[auto_minmax(0,1fr)_6rem]">
          <figure>
            <div aria-hidden="true">
              <PoliticianAvatar
                photoUrl={politician.photoUrl ?? null}
                blobPhotoUrl={politician.blobPhotoUrl ?? null}
                fullName={politician.fullName}
                size="lg"
              />
            </div>
            {photoCredit && <PhotoCredit credit={photoCredit} />}
          </figure>
          <div className="min-w-0 flex-1 space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-brand">
              {candidacy.electionShortTitle}
            </p>
            <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight md:text-4xl">
              {politician.fullName}
            </h1>
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold">
                {candidacy.status === "RETIRE"
                  ? "Campagne présidentielle 2027"
                  : candidacyRoleLabel(politician.civility)}
              </span>
              {/* The same badge language as the field, so a reader arriving from the list sees the
                pastille they clicked, unchanged. Not a link here: the source is a full line just
                below, and two controls to the same URL name one destination twice. */}
              <CandidacyStatusBadge
                status={candidacy.status}
                withdrewReason={candidacy.withdrewReason}
              />
            </p>
            {candidacy.partyLabel &&
              (candidacy.partySlug ? (
                <p className="text-base font-semibold">
                  <Link
                    href={`/partis/${candidacy.partySlug}`}
                    className="inline-flex min-h-11 items-center link-inline"
                    prefetch={false}
                  >
                    {candidacy.partyLabel}
                  </Link>
                </p>
              ) : (
                <p className="text-base font-semibold text-foreground">{candidacy.partyLabel}</p>
              ))}
            <CandidateShareSheet
              slug={slug}
              data={shareData}
              fullName={politician.fullName}
              partyLabel={candidacy.partyLabel}
              photoUrl={normalizeImageUrl(politician.blobPhotoUrl ?? politician.photoUrl ?? null)}
              round1Date={candidacy.round1Date?.toISOString() ?? null}
              stats={cardStats}
            />
          </div>
          {candidacy.partyLabel && (
            <PartyLogo
              logoUrl={candidacy.partyLogoUrl}
              label={candidacy.partyLabel}
              color={candidacy.partyColor}
              size="lg"
              className="col-start-2 justify-self-start sm:col-start-3 sm:row-start-1 sm:justify-self-end"
            />
          )}
        </header>

        {/* Outside the programme guard: it summarises mandates and votes, which exist from the day the
            candidacy is declared. Holding it back left a sourced candidacy with nothing to read. */}
        {candidacy.synthesis !== null && (
          <CandidateSynthesis
            synthesis={candidacy.synthesis}
            generatedAt={candidacy.synthesisGeneratedAt}
            measureCount={candidacy.publishedMeasureCount}
          />
        )}

        {/* No meeting, no block: the fiche never states that a candidate has none. */}
        {rendezVous && <RendezVousPublics page="fiche" rendezVous={rendezVous} />}

        {/* After the synthesis, not before it. A fiche with measures reads synthesis then content;
            reading "no programme" and then a heading that says "programme proposé" inverted that
            for the one case where the page has least to offer. */}
        {!hasProgramme && (
          <section className="rounded-xl border border-dashed bg-muted/30 p-5 md:p-7">
            <h2 className="font-display text-xl font-bold">Contenu disponible sur Poligraph</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground-strong">
              {candidacy.programmeIdentified
                ? "Poligraph a repéré un programme. Son traitement éditorial est en cours."
                : "Poligraph n’a pas encore trouvé ou traité de programme pour cette candidature."}
            </p>
          </section>
        )}

        {hasProgramme && detail && (
          <>
            {/* Measures before the counters, everywhere and not only on mobile.
            The three counters describe the COVERAGE of our own work; they are a caption on the
            measures, not an introduction to them. Reading them first meant scrolling past a
            description of the content to reach the content, which on a phone is the whole first
            screen. One order for every width rather than two: a block that belongs after on a
            phone does not belong before on a desktop, it was simply less costly there. */}
            <CandidateThemes
              themes={detail.themes}
              electionSlug={candidacy.electionSlug}
              candidateSlug={slug}
              measureCount={candidacy.publishedMeasureCount}
              lastReviewedAt={candidacy.lastReviewedAt}
              comparableThemes={selectComparableThemes(themesIndex)}
            />

            <CandidateReaderGuides guides={selectCandidateReaderGuides(readerGuideIndex, slug)} />

            <CandidateStats
              measureCount={candidacy.publishedMeasureCount}
              themesCoveredCount={candidacy.themesCoveredCount}
              mandateCount={detail.mandateCount}
            />

            <CandidateThemeSpread themes={detail.themes} />

            <CandidateRecentVotes votes={detail.recentVotes} politicianSlug={slug} />
          </>
        )}

        {/* Outside the programme guard, like the fact-checks below: a recorded vote does not depend
            on our coverage of a programme. Renders nothing for a candidate who sat in neither
            chamber during the budget debate. */}
        <Suspense fallback={null}>
          <CandidateBudgetVotes
            politicianId={politician.id}
            slug={slug}
            fullName={politician.fullName}
          />
        </Suspense>

        {/* Outside the programme guard: claims are checked whether or not we have processed a
            programme. After the votes, so on a phone the record reads "what they voted, then what
            they said". Its own Suspense boundary so a slow read never holds the header back. */}
        <Suspense fallback={null}>
          <CandidateFactChecksSection slug={slug} />
        </Suspense>

        {/* The candidate's own posts, never checked by us: last of the record, in a frame of
            their own. Their own Suspense boundary, since they come from another network. */}
        <Suspense fallback={null}>
          <CandidatePublicationsSection
            slug={slug}
            auteur={{
              nom: politician.fullName,
              photoUrl: politician.photoUrl ?? null,
              blobPhotoUrl: politician.blobPhotoUrl ?? null,
            }}
          />
        </Suspense>

        {hasProgramme && detail && (
          <>
            <CandidateTransparency
              candidacyStatus={candidacy.status}
              declarationCount={politician.declarations.length}
              probityConvictionCount={detail.probityConvictionCount}
              probityNonDefinitiveConvictionCount={detail.probityNonDefinitiveConvictionCount}
              politicianSlug={slug}
            />
          </>
        )}

        {/* Once the record has been read, before the two closing utility blocks. Same wording on
            every fiche, whoever the candidate is. */}
        <SupportAppeal placement="fiche-candidat" />

        <details className="group rounded-xl border bg-card">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden md:px-6">
            <span className="font-display text-sm font-bold">
              Vérifier le statut de candidature
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
              {candidacy.sourceLabel}
            </span>
            <ChevronDown
              aria-hidden="true"
              className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="border-t border-border px-4 pb-4 pt-3 md:px-6 md:pb-5">
            <p className="text-sm leading-relaxed text-muted-foreground">{candidacy.sourceLabel}</p>
            <a
              href={candidacy.sourceUrl}
              target="_blank"
              rel="nofollow noopener noreferrer"
              aria-label="Consulter l’annonce ou la source originale, lien externe"
              className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline hover:no-underline"
            >
              Consulter l&apos;annonce ou la source originale
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </details>

        {/* The one filled-weight control of the page, and it is an outline: the fiche is about the
            candidacy, so what lies outside it gets a single named exit rather than a navy block
            competing with the measures. The way back to the field is no longer repeated here, it
            is in the bar that stays on screen throughout. */}
        <section className="rounded-xl border bg-card p-4 md:p-6">
          <h2 className="font-display text-[11px] font-bold uppercase tracking-[0.09em] text-muted-foreground-strong">
            Aller plus loin
          </h2>
          <p className="mt-2 text-sm text-muted-foreground-strong">
            Mandats, votes, patrimoine et procédures : hors périmètre de la candidature.
          </p>
          <Link
            href={`/politiques/${slug}`}
            prefetch={false}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-border px-4 font-display text-sm font-bold text-primary hover:border-primary hover:bg-muted md:min-h-[40px]"
          >
            <UserRound aria-hidden="true" className="h-4 w-4 shrink-0" />
            Mandats, votes et parcours politique
          </Link>
        </section>
      </div>
    </>
  );
}
