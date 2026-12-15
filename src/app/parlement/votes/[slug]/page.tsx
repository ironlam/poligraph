import { cache } from "react";
import { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Link from "next/link";
import { seatsFilled } from "@/lib/votes/motions-de-censure";
import { isCensureTemplateSummary } from "@/lib/votes/censure-summary";
import { MotionsDeCensureCallout } from "@/components/votes/MotionsDeCensureCallout";
import { BudgetCallout } from "@/components/budget/BudgetCallout";
import { BUDGET_YEAR, classifyBudgetScrutin } from "@/lib/budget/textes";
import { db } from "@/lib/db";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { Card, CardContent } from "@/components/ui/card";
import { ThemeVotesLink } from "@/components/votes/ThemeVotesLink";
import { DailyVotesPage } from "@/components/votes/DailyVotesPage";
import { formatDate } from "@/lib/utils";
import { THEME_CATEGORY_LABELS, CHAMBER_LABELS } from "@/config/labels";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ArticleJsonLd } from "@/components/seo/JsonLd";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { MissingData } from "@/components/ui/MissingData";
import { currentAffiliationLabel } from "@/lib/votes/current-affiliation";
import { publicVotes } from "@/lib/votes/public-voters";
import { CURRENT_LEGISLATURE } from "@/config/scrutin-importance";
import { getScrutinGroupPositions, getScrutinAnalysis } from "@/lib/data/groupes";
import { getScrutinOfficialGroups } from "@/lib/data/scrutin-official-groups";
import {
  officialGroupCountsView,
  officialSourceOf,
  voteCoverageView,
  type RecordedPositions,
} from "@/lib/votes/scrutin-provenance";
import { DataStatus } from "@/components/parlement/legislature";
import { ScrutinResultCard } from "@/components/votes/ScrutinResultCard";
import { ScrutinOfficialGroups } from "@/components/votes/ScrutinOfficialGroups";
import { GroupPositions } from "@/components/votes/GroupPositions";
import { ScrutinContext } from "@/components/votes/ScrutinContext";
import { ScrutinParDepartement } from "@/components/votes/ScrutinParDepartement";
import { getScrutinVotesParDepartement } from "@/lib/data/scrutin-departements";
import { HistoricalGroupPositions } from "@/components/votes/HistoricalGroupPositions";
import { HISTORICAL_GROUP_POSITIONS_PUBLIC } from "@/config/historical-positions";
import { readHistoricalGroupPositions } from "@/lib/data/historical-group-positions";
import { buildHistoricalPositionsView, planGroupsSection } from "@/lib/votes/historical-positions";
import type { VotePosition } from "@/types";
import { SITE_URL } from "@/config/site";
import { ShareBar } from "@/components/ui/ShareBar";
import { VoteShareSheet } from "@/components/share/VoteShareSheet";
import { toPublicTitleView } from "@/lib/votes/to-public-title-view";
import { formatLegislature } from "@/lib/votes/legislature";
import { extractScrutinNumber } from "@/lib/votes/scrutin-number";
import { isVoteDateArchiveSlug, voteDateArchiveRobotsMetadata } from "@/lib/seo/parliament-robots";
import { isSingleArticleTitle, scrutinRobotsMetadata } from "@/lib/seo/scrutin-robots";
import { getScrutinVideoId } from "@/config/youtube";
import { ScrutinVideoLayout } from "@/components/youtube/ScrutinVideoLayout";
import {
  getArticleAmendmentStats,
  getScrutinDossierProgress,
  getScrutinPrincipalAmendment,
  getSeanceScrutins,
} from "@/lib/data/scrutin-context";
import {
  buildTextProgress,
  canShowTextChapter,
  dossierKindLine,
  formatDay,
  scrutinMotionKind,
} from "@/lib/votes/text-progress";
import { buildSeanceBand } from "@/lib/votes/seance-band";
import { ChapterHeading } from "@/components/votes/scrutin-page/ChapterHeading";
import { TextProgressRail } from "@/components/votes/scrutin-page/TextProgressRail";
import { SeanceBand } from "@/components/votes/scrutin-page/SeanceBand";
import { AmendmentChapter } from "@/components/votes/scrutin-page/AmendmentChapter";
import { ScrutinHero } from "@/components/votes/scrutin-page/ScrutinHero";
import {
  IndividualVotes,
  type IndividualVoter,
} from "@/components/votes/scrutin-page/IndividualVotes";
import { readableOfficialTitle } from "@/lib/votes/readable-title";
import { scrutinMetaDescription } from "@/lib/seo/scrutin-description";
import { decodeHtmlEntities } from "@/lib/parsing/html-utils";

/** Parse externalId into human-readable label: "VTANR5L17V5729" → "Vote n°5729" */
function formatExternalId(externalId: string, chamber: string): string {
  // AN format: VTANR5L17V5729 → extract vote number after last "V"
  const anMatch = externalId.match(/V(\d+)$/);
  if (anMatch) return `Vote n°${anMatch[1]}`;
  // Senate format: "2024-63" → extract number after dash
  const senatMatch = externalId.match(/-(\d+)$/);
  if (senatMatch) return `Vote n°${senatMatch[1]}`;
  return `Scrutin ${chamber === "AN" ? "AN" : "Sénat"} ${externalId}`;
}

export const revalidate = 86400; // ISR: 24h backstop; real changes propagate on-demand via revalidateTag

// ISR-only: return [] so no page is prerendered at build (too many scrutins to
// prerender, and it would OOM on Vercel), but the presence of generateStaticParams
// makes the route ISR-cacheable instead of fully dynamic. Each URL is rendered on
// first request, then served from cache until the next revalidation.
//
// This is only safe because the route does NOT access `searchParams`: combining
// generateStaticParams + searchParams + the "use cache" data functions triggers
// DYNAMIC_SERVER_USAGE. The date archive renders every scrutin of the day for that reason,
// with no tab to read from the URL.
export async function generateStaticParams() {
  return [];
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

/**
 * Get scrutin with redirect support for legacy URLs
 * Returns { scrutin, redirect } where redirect is the slug to redirect to
 */
const getScrutinWithRedirect = cache(async function getScrutinWithRedirect(slugOrId: string) {
  const includeOptions = {
    votes: {
      include: {
        politician: {
          include: {
            currentParty: true,
            mandates: {
              where: { isCurrent: true, parliamentaryData: { isNot: null } },
              take: 1,
              select: {
                parliamentaryData: {
                  select: {
                    parliamentaryGroup: { select: { code: true, name: true } },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: {
        politician: { lastName: "asc" },
      },
    },
    importance: { select: { isKeyVote: true } },
    // Plan 6: public policy title (shown only when APPROVED + valid).
    policyTitle: {
      select: {
        status: true,
        policyTitle: true,
        policySubtitle: true,
        officialSourceUrl: true,
        proceduralLabel: true,
      },
    },
  } as const;

  // 1. Try by slug first (canonical URL - most common case)
  let scrutin = await db.scrutin.findUnique({
    where: { slug: slugOrId },
    include: includeOptions,
  });
  if (scrutin) {
    return { scrutin, redirect: null };
  }

  // 2. Try by internal ID (CUID) - legacy URL
  scrutin = await db.scrutin.findUnique({
    where: { id: slugOrId },
    include: includeOptions,
  });
  if (scrutin) {
    return { scrutin, redirect: scrutin.slug };
  }

  // 3. Try by exact externalId (e.g., "VTANR5L17V5283") - legacy URL
  scrutin = await db.scrutin.findUnique({
    where: { externalId: slugOrId },
    include: includeOptions,
  });
  if (scrutin) {
    return { scrutin, redirect: scrutin.slug };
  }

  // 4. Try by numeric part of externalId (e.g., "5283") - legacy URL
  // External IDs are like "VTANR5L17V5283" - we match the number part. The same number
  // exists in several legislatures: the most recent one wins.
  if (/^\d+$/.test(slugOrId)) {
    scrutin = await db.scrutin.findFirst({
      where: {
        externalId: { endsWith: `V${slugOrId}` },
      },
      orderBy: { legislature: "desc" },
      include: includeOptions,
    });
    if (scrutin) {
      return { scrutin, redirect: scrutin.slug };
    }
  }

  return { scrutin: null, redirect: null };
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;

  // Date archive page (e.g., /votes/2026-03-04)
  if (isVoteDateArchiveSlug(slug)) {
    const date = new Date(slug + "T00:00:00Z");
    if (!isNaN(date.getTime())) {
      const formatted = date.toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
      return {
        title: `Votes du ${formatted}`,
        description: `Scrutins de l'Assemblée nationale et du Sénat du ${formatted}. Résultats, résumés et détails des votes parlementaires.`,
        alternates: { canonical: `/parlement/votes/${slug}` },
        ...voteDateArchiveRobotsMetadata(slug),
      };
    }
  }

  const { scrutin } = await getScrutinWithRedirect(slug);

  if (!scrutin) {
    return missingEntityMetadata("Scrutin non trouvé");
  }

  // Prefer the explanation for the description (more user-friendly), headings skipped.
  const summaryFirstLine = scrutin.summary?.split("\n")[0];
  // A motion de censure is described by its template summary, built from the official figures,
  // ahead of any explanation a model wrote about it.
  const censureLine = isCensureTemplateSummary(scrutin.summary) ? summaryFirstLine : null;
  const description =
    censureLine ||
    scrutinMetaDescription(scrutin.citizenImpact) ||
    summaryFirstLine ||
    `Scrutin du ${formatDate(scrutin.votingDate)} - ${scrutin.result === "ADOPTED" ? "Adopté" : "Rejeté"} avec ${scrutin.votesFor} pour, ${scrutin.votesAgainst} contre et ${scrutin.votesAbstain} abstentions.`;

  // Public title: policy title iff APPROVED + valid, else official (no leak).
  const view = toPublicTitleView(scrutin);
  // Sénat titles stored before the decoder knew « &laquo; » still carry the entity: the
  // <title> must not print it.
  const displayTitle = decodeHtmlEntities(
    view.mode === "policy" ? view.policyTitle : view.officialTitle
  );

  const scrutinNumber = extractScrutinNumber(scrutin.externalId);
  const chamberLabel = scrutin.chamber === "AN" ? "Assemblée nationale" : "Sénat";
  const seoTitle = scrutinNumber
    ? `Scrutin n° ${scrutinNumber} ${chamberLabel} - ${displayTitle}`
    : displayTitle;

  return {
    title: seoTitle,
    description,
    alternates: { canonical: `/parlement/votes/${scrutin.slug}` },
    ...scrutinRobotsMetadata({
      type: scrutin.type,
      totalVotes: scrutin.votesFor + scrutin.votesAgainst + scrutin.votesAbstain,
      citizenImpact: scrutin.citizenImpact,
      isKeyVote: scrutin.importance?.isKeyVote ?? false,
      hasDossier: scrutin.dossierLegislatifId !== null,
      isSingleArticle: isSingleArticleTitle(scrutin.title),
    }),
  };
}

export default async function ScrutinPage({ params }: PageProps) {
  const { slug } = await params;

  // Date archive page (e.g., /votes/2026-03-04). This route never reads searchParams.
  if (isVoteDateArchiveSlug(slug)) {
    const date = new Date(slug + "T00:00:00Z");
    if (!isNaN(date.getTime())) {
      return <DailyVotesPage date={slug} />;
    }
  }

  const { scrutin, redirect } = await getScrutinWithRedirect(slug);

  // Redirect legacy URLs to canonical slug URL
  if (redirect && redirect !== slug) {
    permanentRedirect(`/parlement/votes/${redirect}`);
  }

  if (!scrutin) {
    notFound();
  }

  const [groupPositions, analysis, officialGroups] = await Promise.all([
    getScrutinGroupPositions(scrutin.id),
    getScrutinAnalysis(scrutin.id),
    // Official per-group counts only exist for Assemblée nationale scrutins.
    scrutin.chamber === "AN"
      ? getScrutinOfficialGroups(scrutin.id, scrutin.legislature)
      : Promise.resolve(null),
  ]);
  // After the batch above, not inside it: the pool holds four connections and this page already
  // opens three at once. One indexed query (9 to 18 ms by EXPLAIN on the largest scrutins,
  // 2026-11-15), cached per scrutin.
  const parDepartement = await getScrutinVotesParDepartement(scrutin.id);

  // « Où en est le texte ? »: only with a dossier, read through the relation. Two indexed reads
  // (under 2 ms by EXPLAIN on the largest sitting of the PLF 2027, 2026-12-04), after the batch above.
  const votingDay = scrutin.votingDate.toISOString().slice(0, 10);
  // « Ce que proposait l'amendement »: the PRINCIPAL link only, AN scrutins only (no link exists
  // for the Sénat). One read by primary key (1.5 ms by EXPLAIN, 2026-12-04).
  const [dossierProgress, seanceRows, principalAmendment] = await Promise.all([
    scrutin.dossierLegislatifId ? getScrutinDossierProgress(scrutin.dossierLegislatifId) : null,
    scrutin.dossierLegislatifId
      ? getSeanceScrutins(
          scrutin.dossierLegislatifId,
          scrutin.chamber,
          scrutin.officialSeanceRef,
          votingDay
        )
      : [],
    scrutin.chamber === "AN" ? getScrutinPrincipalAmendment(scrutin.id) : null,
  ]);
  // Same text and article, by fate. 2 ms on the example, 189 ms cold on the largest article
  // (PLF 2027, article 42, 7,395 amendments) by EXPLAIN, 2026-12-04; cached per (texte, article).
  const articleStats =
    principalAmendment?.texteRef && principalAmendment.article
      ? await getArticleAmendmentStats(principalAmendment.texteRef, principalAmendment.article)
      : [];
  const motionKind = scrutinMotionKind(scrutin.title);
  const textProgress =
    dossierProgress &&
    canShowTextChapter({
      motion: motionKind,
      officialDossierRef: scrutin.officialDossierRef,
      dossierExternalId: dossierProgress.externalId,
      dossierNumber: dossierProgress.number,
    })
      ? buildTextProgress({
          timeline: dossierProgress.timeline,
          status: dossierProgress.status,
          filingDate: dossierProgress.filingDate,
          scrutinExternalId: scrutin.externalId,
          votingDate: scrutin.votingDate,
          chamber: scrutin.chamber,
          motion: motionKind,
        })
      : null;
  const seanceBand = buildSeanceBand(
    seanceRows,
    scrutin.id,
    (row) => `/parlement/votes/${row.slug ?? row.id}`
  );

  const isKeyVote = !!scrutin.importance?.isKeyVote;

  // Names on the page: public politicians only. The coverage below still counts every stored row.
  const namedVotes = publicVotes(scrutin.votes);

  const source = officialSourceOf(scrutin.sourceUrl, scrutin.chamber);
  const recorded: RecordedPositions = { POUR: 0, CONTRE: 0, ABSTENTION: 0, NON_VOTANT: 0 };
  for (const vote of scrutin.votes) {
    if (vote.position in recorded) recorded[vote.position as keyof RecordedPositions]++;
  }
  const coverage = voteCoverageView(recorded, scrutin);
  const officialGroupsView = officialGroups
    ? officialGroupCountsView({
        snapshot: officialGroups.snapshot,
        organes: officialGroups.organes,
        scrutin,
      })
    : null;
  // Dated group counts (src/config/historical-positions.ts): the fallback of the official table,
  // read only when the switch is on and that table is not shown.
  const officialGroupsShown = officialGroupsView?.kind === "shown";
  const historicalData =
    HISTORICAL_GROUP_POSITIONS_PUBLIC && scrutin.chamber === "AN" && !officialGroupsShown
      ? await readHistoricalGroupPositions(scrutin.externalId)
      : null;
  const historicalView = historicalData
    ? buildHistoricalPositionsView({ legislature: scrutin.legislature, data: historicalData })
    : null;
  const groupsPlan = planGroupsSection({
    enabled: HISTORICAL_GROUP_POSITIONS_PUBLIC,
    chamber: scrutin.chamber,
    officialGroupsShown,
    view: historicalView,
    hasComputedPositions: groupPositions.length > 0,
  });

  // Public title: policy title iff APPROVED + valid, else official (no leak).
  const view = toPublicTitleView(scrutin);
  const displayTitle = view.mode === "policy" ? view.policyTitle : view.officialTitle;

  // Motion de censure: special threshold-based display. Detected against the OFFICIAL title
  // (logic, not display).
  const isMotionDeCensure = /motion\s+de\s+censure/i.test(scrutin.title);
  // A structuring vote of the year's budget, decided from the official title by a closed rule.
  const budgetClass = classifyBudgetScrutin(scrutin.title);
  const budgetKind = budgetClass?.year === BUDGET_YEAR ? budgetClass : null;
  // Seats filled on the day, from the official count per group: the majority required to censure
  // is half of them plus one (289 with 577 deputies, 288 for the motion of 4 December 2024).
  const censureSeatsFilled =
    isMotionDeCensure && officialGroups?.snapshot.imported
      ? seatsFilled(officialGroups.snapshot.rows.map((row) => row.memberCount))
      : null;
  const videoId = getScrutinVideoId(scrutin.slug);
  // The card only sends readers to /mon-depute while that page exists.
  const monDeputeEnabled = await isFeatureEnabled("MON_DEPUTE_SECTION");

  const scrutinNumber = extractScrutinNumber(scrutin.externalId);
  // H1: the approved explanatory title, else the official one reformatted (form only).
  const heading =
    view.mode === "policy"
      ? { title: view.policyTitle, mention: readableOfficialTitle(view.officialTitle).mention }
      : readableOfficialTitle(view.officialTitle);
  const votersByPosition: Partial<Record<VotePosition, IndividualVoter[]>> = {};
  for (const vote of namedVotes) {
    const label = currentAffiliationLabel({
      group: vote.politician.mandates[0]?.parliamentaryData?.parliamentaryGroup,
      party: vote.politician.currentParty,
    });
    (votersByPosition[vote.position] ??= []).push({
      id: vote.id,
      slug: vote.politician.slug,
      fullName: vote.politician.fullName,
      lastName: vote.politician.lastName,
      affiliation: label ? { text: label.text, title: label.title } : null,
    });
  }
  const sourceName = scrutin.chamber === "AN" ? "de l'Assemblée nationale" : "du Sénat";
  const imported = [
    "titre",
    "date",
    "résultat",
    "décomptes",
    ...(textProgress ? ["parcours du texte"] : []),
    ...(principalAmendment ? ["texte de l'amendement"] : []),
  ];
  const importedList = `${imported.slice(0, -1).join(", ")} et ${imported.at(-1)}`;
  const provenance = `${
    source
      ? `${importedList.charAt(0).toUpperCase()}${importedList.slice(1)} viennent ${sourceName}. `
      : "Le lien enregistré pour ce scrutin ne mène pas à un site institutionnel. "
  }Le thème, le type de scrutin et les synthèses sont produits par PoliGraph.`;

  const shareData = {
    title: displayTitle,
    text: `${formatExternalId(scrutin.externalId, scrutin.chamber)} : ${displayTitle} (${scrutin.result === "ADOPTED" ? "Adopté" : "Rejeté"}, ${scrutin.chamber === "AN" ? "Assemblée nationale" : "Sénat"})`,
    url: `${SITE_URL}/parlement/votes/${scrutin.slug}`,
  };

  return (
    <>
      {scrutin.summary && (
        <ArticleJsonLd
          headline={displayTitle}
          description={scrutin.citizenImpact?.replace(/\*\*/g, "").split(/[.!?]\s/)[0] || undefined}
          datePublished={scrutin.votingDate.toISOString()}
          url={`${SITE_URL}/parlement/votes/${scrutin.slug}`}
          image={`${SITE_URL}/parlement/votes/${scrutin.slug}/opengraph-image`}
        />
      )}
      <ShareBar data={shareData} />
      <Breadcrumb
        items={[
          { label: "Parlement", href: "/parlement" },
          { label: "Votes", href: "/parlement/votes" },
          { label: formatExternalId(scrutin.externalId, scrutin.chamber) },
        ]}
      />

      <ScrutinHero
        kicker={[
          scrutinNumber
            ? `Scrutin public n° ${scrutinNumber}`
            : formatExternalId(scrutin.externalId, scrutin.chamber),
          CHAMBER_LABELS[scrutin.chamber],
          formatDate(scrutin.votingDate).replace(/^1 /, "1er "),
        ].join(" · ")}
        title={heading.title}
        policy={
          view.mode === "policy"
            ? { subtitle: view.policySubtitle ?? null, officialTitle: view.officialTitle }
            : null
        }
        theme={
          scrutin.theme
            ? {
                label: THEME_CATEGORY_LABELS[scrutin.theme],
                href: `/parlement/votes/themes/${scrutin.theme.toLowerCase().replace(/_/g, "-")}`,
              }
            : null
        }
        pills={[
          formatLegislature(scrutin.legislature),
          ...(heading.mention ? [heading.mention] : []),
        ]}
      />

      <div className="container mx-auto px-4 pb-8">
        <ScrutinVideoLayout
          videoId={videoId}
          videoTitle={displayTitle}
          header={
            // Overlaps the band: the result stays the first thing read under the title.
            <ScrutinResultCard
              className="relative -mt-16 mb-8"
              votesFor={scrutin.votesFor}
              votesAgainst={scrutin.votesAgainst}
              votesAbstain={scrutin.votesAbstain}
              result={scrutin.result}
              source={source}
              otherSourceUrl={source ? null : scrutin.sourceUrl}
              isMotionDeCensure={isMotionDeCensure}
              seatsFilled={censureSeatsFilled}
              monDeputeHref={scrutin.chamber === "AN" && monDeputeEnabled ? "/mon-depute" : null}
            />
          }
        >
          {isMotionDeCensure && scrutin.chamber === "AN" && (
            <MotionsDeCensureCallout className="-mt-4 mb-8" />
          )}
          {budgetKind && <BudgetCallout kind={budgetKind} className="-mt-4 mb-8" />}
          <div className="mb-8">
            <VoteShareSheet
              slug={scrutin.slug ?? scrutin.id}
              data={shareData}
              // No image in two cases, where the scrutin is shared by link only. A motion de censure
              // counts the votes in favour only, so a for/against bar would misstate it. And a
              // scrutin whose link does not lead to its chamber's site cannot print "Source".
              card={
                isMotionDeCensure || !source
                  ? null
                  : {
                      title: displayTitle,
                      chamberLabel: CHAMBER_LABELS[scrutin.chamber],
                      dateLabel: formatDate(scrutin.votingDate),
                      adopted: scrutin.result === "ADOPTED",
                      votesFor: scrutin.votesFor,
                      votesAgainst: scrutin.votesAgainst,
                      votesAbstain: scrutin.votesAbstain,
                      callToAction:
                        scrutin.chamber === "AN" && monDeputeEnabled
                          ? "Et votre député ? poligraph.fr/mon-depute"
                          : "Le détail du vote sur poligraph.fr",
                      source: `Source : ${source.label}, scrutin du ${formatDate(scrutin.votingDate)}`,
                    }
              }
            />
          </div>
        </ScrutinVideoLayout>

        {/* Synthèse PoliGraph et enjeux */}
        <ScrutinContext
          summary={scrutin.summary}
          citizenImpact={scrutin.citizenImpact}
          analysis={analysis}
          isKeyVote={isKeyVote}
        />

        {dossierProgress && textProgress ? (
          <section aria-labelledby="sc-chapitre-texte" className="mb-8">
            <ChapterHeading number={1} id="sc-chapitre-texte">
              Où en est le texte ?
            </ChapterHeading>
            <TextProgressRail
              dossierHref={`/parlement/dossiers/${dossierProgress.slug ?? dossierProgress.id}`}
              dossierTitle={dossierProgress.shortTitle || dossierProgress.title}
              dossierLine={dossierKindLine(dossierProgress.number, dossierProgress.authors)}
              view={textProgress}
            />
            {seanceBand ? (
              <SeanceBand
                band={seanceBand}
                dayLabel={formatDay(votingDay)}
                dayArchiveHref={`/parlement/votes/${votingDay}`}
              />
            ) : null}
          </section>
        ) : null}

        {principalAmendment ? (
          <section aria-labelledby="sc-chapitre-amendement" className="mb-8">
            <ChapterHeading number={textProgress ? 2 : 1} id="sc-chapitre-amendement">
              Ce que proposait l&apos;amendement
            </ChapterHeading>
            <AmendmentChapter amendment={principalAmendment} articleStats={articleStats} />
          </section>
        ) : null}

        <section aria-labelledby="sc-chapitre-votes" className="mb-8">
          <ChapterHeading
            number={1 + (textProgress ? 1 : 0) + (principalAmendment ? 1 : 0)}
            id="sc-chapitre-votes"
          >
            Qui a voté quoi
          </ChapterHeading>

          {/* Groupes : décompte officiel, puis positions calculées */}
          {(officialGroupsView || groupPositions.length > 0 || scrutin.chamber === "AN") && (
            <section aria-labelledby="scrutin-groups-title" className="mb-8">
              <h3 id="scrutin-groups-title" className="mb-4 font-display text-lg font-bold">
                Par groupe parlementaire
              </h3>
              {officialGroupsView && officialGroups && (
                <ScrutinOfficialGroups
                  view={officialGroupsView}
                  source={source}
                  fetchedAt={officialGroups.fetchedAt}
                />
              )}
              {groupsPlan.showHistorical && historicalView && (
                <HistoricalGroupPositions view={historicalView} scrutinDate={scrutin.votingDate} />
              )}
              {groupsPlan.showCurrentAffiliationPositions && (
                <Card>
                  <CardContent className="pt-6">
                    <GroupPositions positions={groupPositions} chamber={scrutin.chamber} />
                  </CardContent>
                </Card>
              )}
              {groupPositions.length === 0 &&
                !groupsPlan.dropsLegacyNotice &&
                scrutin.chamber === "AN" &&
                scrutin.legislature !== CURRENT_LEGISLATURE && (
                  <MissingData title="Positions calculées non affichées">
                    L&apos;appartenance des députés aux groupes de la {scrutin.legislature}
                    <sup>e</sup> législature n&apos;est pas encore documentée. Le résultat officiel
                    et les votes individuels enregistrés restent disponibles sur cette page.
                  </MissingData>
                )}
            </section>
          )}

          <section
            aria-labelledby="votes-individuels"
            className="mb-8 rounded-xl border bg-card p-4 sm:p-6"
          >
            <h3 id="votes-individuels" className="font-display text-lg font-bold">
              Votes individuels
            </h3>
            <div className="mb-4 mt-2 space-y-1">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <DataStatus
                  status={coverage.status}
                  scope="Votes individuels"
                  showScope
                  label={coverage.label}
                  description={coverage.description}
                />
              </p>
              <p className="text-sm text-muted-foreground">{coverage.summary}</p>
            </div>
            {namedVotes.length > 0 ? (
              <>
                <IndividualVotes byPosition={votersByPosition} />
                <p className="mt-4 text-xs text-muted-foreground">
                  Le groupe ou le parti indiqué sous chaque nom est l&apos;affiliation actuelle du
                  député. Il peut différer de celle qu&apos;il avait le jour du vote. La source ne
                  liste pas les parlementaires absents. L&apos;absence d&apos;un nom dans ces
                  colonnes n&apos;indique ni une abstention ni une absence.
                </p>
              </>
            ) : null}
          </section>

          <ScrutinParDepartement departements={parDepartement} chamber={scrutin.chamber} />
        </section>
      </div>

      <footer className="bg-muted">
        <div className="container mx-auto flex flex-col gap-4 px-4 py-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <div aria-hidden="true" className="flex h-1 w-10 overflow-hidden rounded-full">
              <span className="flex-1 bg-[#002654]" />
              <span className="flex-1 bg-white" />
              <span className="flex-1 bg-[#ed2939]" />
            </div>
            <p className="text-sm text-muted-foreground-strong">{provenance}</p>
          </div>
          {/* Where to go next: the thematic landing, the way back to the list, a correction. */}
          <nav
            aria-label="Aller plus loin"
            className="flex flex-col gap-2 sm:flex-row sm:flex-wrap"
          >
            {scrutin.theme && <ThemeVotesLink theme={scrutin.theme} />}
            <Button asChild variant="outline" size="lg" className="min-h-11">
              <Link href="/parlement/votes">
                <ArrowLeft aria-hidden="true" />
                Retour aux scrutins
              </Link>
            </Button>
            <Button asChild variant="ghost" size="lg" className="min-h-11">
              <Link
                href={`/signaler?from=${encodeURIComponent(`/parlement/votes/${scrutin.slug ?? scrutin.id}`)}`}
                prefetch={false}
              >
                Signaler une erreur
              </Link>
            </Button>
          </nav>
        </div>
      </footer>
    </>
  );
}
