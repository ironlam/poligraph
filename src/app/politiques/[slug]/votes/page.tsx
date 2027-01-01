import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { SimplePagination } from "@/components/ui/SimplePagination";
import { getPrebuiltPoliticianSlugs } from "@/lib/data/politician-static-params";
import { getPoliticianForVotesPage, getPoliticianVotesPage } from "@/lib/data/politician-votes";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toPublicTitleView, displayTitleOf } from "@/lib/votes/to-public-title-view";
import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import { VoteStats, VotePositionBadge, VotingResultBadge } from "@/components/votes";
import { ScrutinTypeTabs } from "@/components/votes/ScrutinTypeTabs";
import { PoliticianBudgetVotes } from "@/components/budget/PoliticianBudgetVotes";
import { getPoliticianBudgetVotes } from "@/lib/data/budget";
import { BUDGET_YEAR } from "@/lib/budget/textes";
import { formatDate } from "@/lib/utils";
import { ArrowLeft, ExternalLink, Info } from "lucide-react";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { feminizeRole, SCRUTIN_TYPE_LABELS, SCRUTIN_TYPE_COLORS } from "@/config/labels";
import {
  getPoliticianVoteChamberCoverage,
  getPoliticianVoteTabCounts,
} from "@/services/vote-stats";
import { politicianRobotsMetadata } from "@/lib/seo/politician-robots";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { getPoliticianIndexSignals } from "@/lib/data/politician-index-signals";
import { SeoIntro } from "@/components/seo/SeoIntro";
import {
  resolveVoteCorpusChamber,
  buildPoliticianVotesSeo,
  buildPoliticianVotesIntro,
} from "@/lib/seo/politician-votes-metadata";
import type { ScrutinType } from "@/generated/prisma";
import { parsePageParam } from "@/lib/data/query-params";
import { formatLegislature } from "@/lib/votes/legislature";
import { resolveLegislatureSelection } from "@/lib/votes/legislature-perimeter";
import { getPoliticianAnLegislatures } from "@/services/politician-legislature-votes";
import { loadParliamentaryOverview } from "@/lib/data/parliamentary-overview";
import { KeyTextsCard } from "@/components/politicians/ParliamentaryOverview";

export const revalidate = 86400; // ISR: 24h backstop; real changes propagate on-demand via revalidateTag (pagination is client-side)

const TYPE_TAB_MAP: Record<string, { type?: ScrutinType; excludeType?: ScrutinType }> = {
  votes: { excludeType: "AMENDEMENT" },
  amendements: { type: "AMENDEMENT" },
};

export async function generateStaticParams() {
  return (await getPrebuiltPoliticianSlugs()).map((slug) => ({ slug }));
}

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string; type?: string; legislature?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const [politician, signals] = await Promise.all([
    getPoliticianForVotesPage(slug),
    getPoliticianIndexSignals(slug),
  ]);

  if (!politician) {
    return missingEntityMetadata("Politicien non trouvé");
  }

  const chamber = resolveVoteCorpusChamber(await getPoliticianVoteChamberCoverage(politician.id));
  // Same figure as the page's subtitle: the default legislature for the Assemblée nationale,
  // every vote otherwise.
  const totalVotes =
    chamber === "AN"
      ? ((await getPoliticianAnLegislatures(politician.id))[0]?.totalVotes ?? 0)
      : (await getPoliticianVoteTabCounts(politician.id)).totalAll;
  const seo = buildPoliticianVotesSeo(politician.fullName, chamber, totalVotes);

  return {
    title: seo.title,
    description: seo.description,
    // A sub-tab is never richer than its profile: when the profile is noindexed
    // for lack of content (issue #385), the votes tab — empty for anyone who
    // never sat in parliament — must not stay crawlable on its own.
    ...(signals ? politicianRobotsMetadata(signals) : {}),
    alternates: { canonical: `/politiques/${slug}/votes` },
  };
}

function statsScopeLabel(
  currentSeat: { type: string } | undefined,
  lastSeat: { type: string } | undefined
): string {
  if (currentSeat) return "Mandat en cours";
  if (!lastSeat) return "Tous mandats confondus";
  return lastSeat.type === "DEPUTE" ? "Assemblée nationale, tous mandats" : "Sénat, tous mandats";
}

export default async function PoliticianVotesPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  const page = parsePageParam(sp.page);
  const limit = 20;
  const typeTab = sp.type || "votes";

  const politician = await getPoliticianForVotesPage(slug);

  if (!politician) {
    notFound();
  }

  const typeFilter = TYPE_TAB_MAP[typeTab] ?? {};
  const isSeat = (m: { type: string }) => m.type === "DEPUTE" || m.type === "SENATEUR";
  const currentSeat = politician.mandates.find((m) => m.isCurrent && isSeat(m));
  // Without a current seat the statistics cover every vote in the chamber of the last one.
  const lastSeat = politician.mandates.find(isSeat);
  const voteChambers = await getPoliticianVoteChamberCoverage(politician.id);
  const chamber = resolveVoteCorpusChamber(voteChambers);

  // The legislature selector only exists for the Assemblée nationale: Sénat rows number their
  // sessions by year (#590) and a mixed or empty corpus gets no legislature scoping.
  const legislatureOptions =
    chamber === "AN" ? await getPoliticianAnLegislatures(politician.id) : [];
  const legislature = resolveLegislatureSelection(
    sp.legislature,
    legislatureOptions.map((option) => option.legislature)
  );
  const defaultLegislature = legislatureOptions[0]?.legislature ?? null;

  const voteData = await getPoliticianVotesPage(
    politician.id,
    page,
    limit,
    typeFilter,
    legislature
  );
  // First page only: the block is the same on every page and tab, and `?page=` is crawl-blocked.
  const [budgetVotes, overview] =
    page === 1
      ? await Promise.all([
          getPoliticianBudgetVotes(politician.id, BUDGET_YEAR),
          loadParliamentaryOverview({
            politicianId: politician.id,
            mandate: currentSeat,
          }),
        ])
      : [[], null];
  const { votes, totalPages, stats, perimeter, totalAll, amendmentCount, nonAmendmentCount } =
    voteData;

  const buildUrl = (p: number, tabKey: string, forLegislature: number | null = legislature) => {
    const params = new URLSearchParams();
    if (tabKey && tabKey !== "votes") params.set("type", tabKey);
    if (forLegislature !== null && forLegislature !== defaultLegislature) {
      params.set("legislature", String(forLegislature));
    }
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return `/politiques/${slug}/votes${qs ? `?${qs}` : ""}`;
  };

  const tabs = [
    {
      key: "votes",
      label: "Textes de loi",
      count: nonAmendmentCount,
      href: buildUrl(1, "votes"),
    },
    {
      key: "amendements",
      label: "Amendements",
      count: amendmentCount,
      href: buildUrl(1, "amendements"),
    },
    { key: "tous", label: "Tous", count: totalAll, href: buildUrl(1, "tous") },
  ];

  const hasMultipleTypes = amendmentCount > 0 && nonAmendmentCount > 0;

  const seo = buildPoliticianVotesSeo(politician.fullName, chamber);
  const legislatureLabel = legislature !== null ? formatLegislature(legislature) : undefined;
  const legislatureTabs = legislatureOptions.map((option) => ({
    key: String(option.legislature),
    label: formatLegislature(option.legislature),
    count: option.totalVotes,
    href: buildUrl(1, typeTab, option.legislature),
  }));
  // Deterministic, built from the tab counts already loaded above: no extra
  // query, no participation rate, no reading of the voting behaviour.
  const introText = buildPoliticianVotesIntro({
    fullName: politician.fullName,
    chamber,
    totalVotes: totalAll,
    amendmentVotes: amendmentCount,
    scopeLabel: legislatureLabel,
  });

  return (
    <div className="container mx-auto px-4 pt-4 pb-8">
      <Breadcrumb
        items={[
          { label: "Politiques", href: "/politiques" },
          { label: politician.fullName, href: `/politiques/${slug}` },
          { label: "Votes" },
        ]}
      />

      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <Link
          href={`/politiques/${slug}`}
          className="inline-flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
          aria-label={`Retour au profil de ${politician.fullName}`}
          title={`Retour au profil de ${politician.fullName}`}
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <PoliticianAvatar
          photoUrl={politician.photoUrl}
          blobPhotoUrl={politician.blobPhotoUrl}
          firstName={politician.firstName}
          lastName={politician.lastName}
          size="md"
        />
        <div>
          <h1 className="text-2xl font-display font-extrabold tracking-tight">{seo.heading}</h1>
          {/* The perimeter's count, the same as the intro: each tab carries its own. */}
          <p className="text-muted-foreground">
            {totalAll.toLocaleString("fr-FR")}{" "}
            {totalAll > 1 ? "votes enregistrés" : "vote enregistré"}
            {legislatureLabel ? `, ${legislatureLabel}` : ", tous mandats confondus"}
          </p>
        </div>
      </div>

      {introText && <SeoIntro text={introText} />}

      {/* NON_VOTANT context note for president of chamber */}
      {(() => {
        const presidentMandate = politician.mandates.find(
          (m) => m.isCurrent && m.role && /^Président /.test(m.role)
        );
        if (presidentMandate) {
          const roleLabel = feminizeRole(presidentMandate.role!, politician.civility);
          return (
            <div className="flex items-start gap-3 p-4 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-lg mb-8">
              <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <p className="text-sm text-blue-800 dark:text-blue-200">
                En tant que <strong>{roleLabel}</strong>, {politician.fullName} ne participe
                traditionnellement pas aux votes afin de garantir l&apos;impartialité de la
                présidence. Les statistiques de participation ne sont pas significatives.
              </p>
            </div>
          );
        }
        return null;
      })()}

      {overview &&
        overview.keyTexts.length > 0 &&
        (legislature === null || legislature === defaultLegislature) && (
          <div className="mb-8">
            <KeyTextsCard keyTexts={overview.keyTexts} />
          </div>
        )}

      <PoliticianBudgetVotes
        fullName={politician.fullName}
        year={BUDGET_YEAR}
        votes={budgetVotes}
      />

      {/* Legislature tabs (Assemblée nationale, several legislatures with recorded votes) */}
      {legislatureTabs.length > 1 && legislature !== null && (
        <ScrutinTypeTabs
          tabs={legislatureTabs}
          activeKey={String(legislature)}
          ariaLabel="Choisir une législature"
        />
      )}

      {/* Type tabs */}
      {hasMultipleTypes && (
        <ScrutinTypeTabs tabs={tabs} activeKey={typeTab} ariaLabel="Type de scrutin" />
      )}

      <div className="grid lg:grid-cols-3 gap-8">
        {/* Main content */}
        <div className="lg:col-span-2">
          {votes.length > 0 ? (
            <div className="space-y-3">
              {votes.map((vote) => {
                // Public title: policy iff APPROVED + valid, else official (no leak).
                const view = toPublicTitleView(vote.scrutin);
                return (
                  <Card key={vote.id} className="hover:shadow-sm transition-shadow">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <Link
                            href={`/parlement/votes/${vote.scrutin.slug || vote.scrutin.id}`}
                            className="font-medium hover:underline line-clamp-2"
                          >
                            {displayTitleOf(view)}
                            {view.mode === "policy" && (
                              <Badge
                                variant="accent"
                                className="ml-1.5 align-middle text-[10px] font-medium"
                              >
                                Titre explicatif
                              </Badge>
                            )}
                          </Link>
                          <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-muted-foreground">
                            {vote.scrutin.type && vote.scrutin.type !== "AUTRE" && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-xs font-medium ${SCRUTIN_TYPE_COLORS[vote.scrutin.type]}`}
                              >
                                {SCRUTIN_TYPE_LABELS[vote.scrutin.type]}
                              </span>
                            )}
                            <span>{formatDate(vote.scrutin.votingDate)}</span>
                            <VotingResultBadge result={vote.scrutin.result} />
                            {vote.scrutin.sourceUrl && (
                              <a
                                href={vote.scrutin.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 hover:text-foreground"
                                aria-label="Consulter le scrutin à la source (ouvre un nouvel onglet)"
                                title="Consulter le scrutin à la source"
                              >
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </div>
                        <VotePositionBadge position={vote.position} />
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                Aucun vote enregistré pour ce représentant
              </CardContent>
            </Card>
          )}

          {/* Pagination */}
          <SimplePagination
            page={page}
            totalPages={totalPages}
            buildUrl={(p) => buildUrl(p, typeTab)}
          />
        </div>

        {/* Sidebar: above the list on a phone, where it used to sit under 27 pages of votes. */}
        <div className="order-first lg:order-none">
          <VoteStats
            stats={stats}
            scope={
              legislatureLabel && perimeter
                ? { label: legislatureLabel, issue: perimeter.issue, periods: perimeter.periods }
                : // Without a legislature the list covers every mandate, the figures the current
                  // seat when there is one (getPoliticianVotingStats).
                  {
                    label: statsScopeLabel(currentSeat, lastSeat),
                    issue: null,
                    periods: [],
                  }
            }
            isChamberPresident={politician.mandates.some(
              (m) => m.isCurrent && m.role != null && /^Président /.test(m.role)
            )}
          />
        </div>
      </div>
    </div>
  );
}
