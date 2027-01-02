import Link from "next/link";
import { db } from "@/lib/db";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateShort } from "@/lib/utils";
import { AdminDeleteButton } from "@/components/admin/AdminDeleteButton";
import { FACTCHECK_RATING_LABELS } from "@/config/labels";
import { FACTCHECK_SOURCE_SILENCE_DAYS } from "@/config/factcheck-feeds";
import type { Prisma, PublicationStatus } from "@/generated/prisma";
import type { FactCheckRating } from "@/generated/prisma";
import { PublicationStatusSelect } from "@/components/admin/PublicationStatusSelect";
import {
  VerdictSelect,
  ClaimantToggle,
  AddMentionButton,
  MentionReviewButton,
} from "@/components/admin/FactcheckActions";
import { MENTION_TO_REVIEW_WHERE, needsMentionReview } from "@/lib/factchecks/mention-review";
import { isPendingVerdict, PENDING_VERDICT_WHERE } from "@/lib/factchecks/pending-verdict";
import {
  getPipelineSourceFreshness,
  type PipelineSourceFreshness,
} from "@/lib/factchecks/source-freshness";
import { updateFactcheckStatus } from "./actions";
import { parsePageParam } from "@/lib/data/query-params";
import {
  BulkSelectionProvider,
  RowCheckbox,
  SelectAllCheckbox,
} from "@/components/admin/bulk/BulkSelection";
import { BULK_MAX } from "@/lib/admin/bulk";
import { FactcheckBulkBar } from "./_components/FactcheckBulkBar";

interface PageProps {
  searchParams: Promise<{
    search?: string;
    source?: string;
    rating?: string;
    status?: string;
    review?: string;
    page?: string;
    taille?: string;
  }>;
}

const ITEMS_PER_PAGE = 20;
/** The long page matches the batch ceiling, so "tout cocher" fills exactly one batch. */
const LONG_PAGE = BULK_MAX;

async function getFactChecks(params: {
  search?: string;
  source?: string;
  rating?: FactCheckRating;
  status?: PublicationStatus;
  toReview: boolean;
  page: number;
  perPage: number;
}) {
  const where: Prisma.FactCheckWhereInput = {};

  if (params.search) {
    where.title = { contains: params.search, mode: "insensitive" };
  }

  if (params.source) {
    where.source = params.source;
  }

  if (params.rating) {
    where.verdictRating = params.rating;
  }

  if (params.status) {
    where.publicationStatus = params.status;
  }

  if (params.toReview) {
    where.mentions = { some: MENTION_TO_REVIEW_WHERE };
  }

  const [factChecks, total] = await Promise.all([
    db.factCheck.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.perPage,
      take: params.perPage,
      select: {
        id: true,
        title: true,
        sourceUrl: true,
        source: true,
        verdict: true,
        verdictRating: true,
        publicationStatus: true,
        publishedAt: true,
        mentions: {
          select: {
            id: true,
            isClaimant: true,
            matchedName: true,
            reviewedAt: true,
            fullNameMatch: true,
            politician: { select: { slug: true, fullName: true } },
          },
        },
        _count: { select: { mentions: true } },
      },
    }),
    db.factCheck.count({ where }),
  ]);

  return { factChecks, total, totalPages: Math.ceil(total / params.perPage) };
}

async function getStats() {
  const [total, totalMentions, mentionsToReview, pendingVerdicts, byRating] = await Promise.all([
    db.factCheck.count(),
    db.factCheckMention.count(),
    db.factCheckMention.count({ where: MENTION_TO_REVIEW_WHERE }),
    db.factCheck.count({ where: { ...PENDING_VERDICT_WHERE, publicationStatus: "DRAFT" } }),
    db.factCheck.groupBy({
      by: ["verdictRating"],
      _count: true,
      orderBy: { _count: { verdictRating: "desc" } },
    }),
  ]);

  return {
    total,
    totalMentions,
    mentionsToReview,
    pendingVerdicts,
    byRating: Object.fromEntries(byRating.map((r) => [r.verdictRating, r._count])) as Record<
      string,
      number
    >,
  };
}

async function getSources() {
  const sources = await db.factCheck.groupBy({
    by: ["source"],
    _count: true,
    orderBy: { _count: { source: "desc" } },
  });
  return sources.map((s) => ({ name: s.source, count: s._count }));
}

async function getPipelineHealth() {
  const now = Date.now();
  const [lastSync, last7Days, sourceFreshness] = await Promise.all([
    db.factCheck.findFirst({
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    db.factCheck.count({
      where: {
        createdAt: { gte: new Date(now - 7 * 24 * 60 * 60 * 1000) },
      },
    }),
    getPipelineSourceFreshness(new Date(now)),
  ]);

  return { lastSync: lastSync?.createdAt, last7Days, sourceFreshness };
}

/** "TF1 Info : 2 j", "Le Monde : jamais", for one chip of the freshness block. */
function freshnessLabel(line: PipelineSourceFreshness): string {
  if (line.daysSilent === null) return `${line.source} : jamais`;
  if (line.daysSilent === 0) return `${line.source} : aujourd'hui`;
  return `${line.source} : ${line.daysSilent} j`;
}

function freshnessTitle(line: PipelineSourceFreshness): string {
  const parts: string[] = [];
  if (line.lastItemAt === null) parts.push("Aucune vérification reçue");
  else parts.push(`Dernière vérification reçue : ${formatDateShort(line.lastItemAt)}`);
  if (line.hasFeed) parts.push("flux RSS suivi");
  if (line.pendingVerdicts > 0) parts.push(`${line.pendingVerdicts} verdict(s) à saisir`);
  return parts.join(", ");
}

const RATING_OPTIONS: FactCheckRating[] = [
  "TRUE",
  "MOSTLY_TRUE",
  "HALF_TRUE",
  "MISLEADING",
  "OUT_OF_CONTEXT",
  "MOSTLY_FALSE",
  "FALSE",
  "UNVERIFIABLE",
];

export default async function AdminFactchecksPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const page = parsePageParam(params.page);
  const perPage = params.taille === String(LONG_PAGE) ? LONG_PAGE : ITEMS_PER_PAGE;
  const rating = RATING_OPTIONS.includes(params.rating as FactCheckRating)
    ? (params.rating as FactCheckRating)
    : undefined;

  const VALID_STATUSES = ["PUBLISHED", "DRAFT", "ARCHIVED", "EXCLUDED", "REJECTED"];
  const status = VALID_STATUSES.includes(params.status || "")
    ? (params.status as PublicationStatus)
    : undefined;

  const [{ factChecks, total, totalPages }, stats, sources, health] = await Promise.all([
    getFactChecks({
      search: params.search,
      source: params.source,
      rating,
      status,
      toReview: params.review === "1",
      page,
      perPage,
    }),
    getStats(),
    getSources(),
    getPipelineHealth(),
  ]);

  const hasFilters = !!(
    params.search ||
    params.source ||
    params.rating ||
    params.status ||
    params.review
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">Fact-checks</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {stats.total} fact-checks — {stats.totalMentions} mentions
        </p>
        <Link
          href="/admin/factchecks/themes"
          className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
        >
          Valider les thèmes proposés
        </Link>
        {stats.pendingVerdicts > 0 && (
          <Link
            href="/admin/factchecks/verdicts"
            prefetch={false}
            className="ml-4 mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
          >
            Saisir les verdicts des articles lus par flux RSS ({stats.pendingVerdicts})
          </Link>
        )}
        {stats.mentionsToReview > 0 && (
          <Link
            href={{
              pathname: "/admin/factchecks",
              query: {
                ...params,
                review: params.review === "1" ? undefined : "1",
                page: undefined,
              },
            }}
            prefetch={false}
            className="ml-4 mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
          >
            {params.review === "1"
              ? "Voir tous les fact-checks"
              : `Valider les mentions sur un seul mot (${stats.mentionsToReview})`}
          </Link>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold tabular-nums">{stats.total}</div>
            <p className="text-xs text-muted-foreground mt-0.5">Total</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold tabular-nums text-primary">
              {stats.totalMentions}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">Mentions</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold tabular-nums text-red-600">
              {(stats.byRating["FALSE"] || 0) + (stats.byRating["MOSTLY_FALSE"] || 0)}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">Faux / Plutôt faux</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold tabular-nums text-green-600">
              {(stats.byRating["TRUE"] || 0) + (stats.byRating["MOSTLY_TRUE"] || 0)}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">Vrai / Plutôt vrai</p>
          </CardContent>
        </Card>
      </div>

      {/* Pipeline health */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Dernière synchronisation</p>
              <p className="text-sm font-semibold">
                {health.lastSync ? formatDateShort(health.lastSync) : "Jamais"}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">7 derniers jours</p>
              <p className="text-sm font-semibold">{health.last7Days} fact-checks</p>
            </div>
            <div className="flex-1 min-w-[200px]">
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Dernière vérification reçue, par rédaction (en rouge : rien depuis plus de{" "}
                {FACTCHECK_SOURCE_SILENCE_DAYS} jours)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {health.sourceFreshness.map((s) => (
                  <span
                    key={s.source}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded-full ${
                      s.silent
                        ? "bg-red-50 text-red-600 border border-red-200"
                        : "bg-green-50 text-green-600 border border-green-200"
                    }`}
                    title={freshnessTitle(s)}
                  >
                    {freshnessLabel(s)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <form className="flex-1 min-w-[200px]">
          <input
            type="search"
            name="search"
            placeholder="Rechercher un fact-check..."
            defaultValue={params.search}
            className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background"
          />
          {params.source && <input type="hidden" name="source" value={params.source} />}
          {params.rating && <input type="hidden" name="rating" value={params.rating} />}
          {params.review && <input type="hidden" name="review" value={params.review} />}
        </form>

        {/* Source filter chips */}
        <div className="flex flex-wrap gap-1.5">
          <Link
            href={{
              pathname: "/admin/factchecks",
              query: { ...params, source: undefined, page: undefined },
            }}
            className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
              !params.source
                ? "bg-primary text-primary-foreground border-primary"
                : "border-border hover:bg-muted"
            }`}
          >
            Toutes sources
          </Link>
          {sources.slice(0, 6).map((s) => (
            <Link
              key={s.name}
              href={{
                pathname: "/admin/factchecks",
                query: { ...params, source: s.name, page: undefined },
              }}
              className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                params.source === s.name
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border hover:bg-muted"
              }`}
            >
              {s.name} ({s.count})
            </Link>
          ))}
        </div>

        {/* Rating filter chips */}
        <div className="flex flex-wrap gap-1.5">
          <Link
            href={{
              pathname: "/admin/factchecks",
              query: { ...params, rating: undefined, page: undefined },
            }}
            className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
              !params.rating
                ? "bg-primary text-primary-foreground border-primary"
                : "border-border hover:bg-muted"
            }`}
          >
            Tous verdicts
          </Link>
          {RATING_OPTIONS.map((r) => (
            <Link
              key={r}
              href={{
                pathname: "/admin/factchecks",
                query: { ...params, rating: r, page: undefined },
              }}
              className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                params.rating === r
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border hover:bg-muted"
              }`}
            >
              {FACTCHECK_RATING_LABELS[r]}
            </Link>
          ))}
        </div>

        {/* Publication status filter */}
        <div className="flex flex-wrap gap-1.5">
          <Link
            href={{
              pathname: "/admin/factchecks",
              query: { ...params, status: undefined, page: undefined },
            }}
            prefetch={false}
            className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
              !params.status
                ? "bg-primary text-primary-foreground border-primary"
                : "border-border hover:bg-muted"
            }`}
          >
            Tous statuts
          </Link>
          {(["PUBLISHED", "DRAFT", "EXCLUDED"] as const).map((s) => (
            <Link
              key={s}
              href={{
                pathname: "/admin/factchecks",
                query: { ...params, status: s, page: undefined },
              }}
              prefetch={false}
              className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                params.status === s
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border hover:bg-muted"
              }`}
            >
              {{ PUBLISHED: "Publié", DRAFT: "Brouillon", EXCLUDED: "Exclu" }[s]}
            </Link>
          ))}
        </div>
      </div>

      {/* Table */}
      <BulkSelectionProvider selectableIds={factChecks.map((fc) => fc.id)}>
        <Card>
          <CardContent className="p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 border-b border-border">
              <div className="flex flex-wrap items-center gap-2">
                <SelectAllCheckbox label={`Tout cocher (${factChecks.length})`} />
                <span className="text-sm text-muted-foreground">
                  {total} fact-check{total !== 1 ? "s" : ""} trouvé{total !== 1 ? "s" : ""}
                </span>
              </div>
              <div className="flex items-center gap-3">
                {total > ITEMS_PER_PAGE && (
                  <Link
                    href={{
                      pathname: "/admin/factchecks",
                      query: {
                        ...params,
                        taille: perPage === LONG_PAGE ? undefined : String(LONG_PAGE),
                        page: undefined,
                      },
                    }}
                    prefetch={false}
                    className="inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline"
                  >
                    {perPage === LONG_PAGE
                      ? `Revenir à ${ITEMS_PER_PAGE} par page`
                      : `Afficher ${LONG_PAGE} par page`}
                  </Link>
                )}
                {totalPages > 1 && (
                  <span className="text-xs text-muted-foreground">
                    Page {page}/{totalPages}
                  </span>
                )}
              </div>
            </div>

            {factChecks.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left">
                      <th className="w-11 px-1 py-3">
                        <span className="sr-only">Sélection</span>
                      </th>
                      <th className="px-4 py-3 font-medium text-muted-foreground">Titre</th>
                      <th className="px-4 py-3 font-medium text-muted-foreground">Source</th>
                      <th className="px-4 py-3 font-medium text-muted-foreground">Verdict</th>
                      <th className="px-4 py-3 font-medium text-muted-foreground">Statut</th>
                      <th className="px-4 py-3 font-medium text-muted-foreground">Mentions</th>
                      <th className="px-4 py-3 font-medium text-muted-foreground">Date</th>
                      <th className="px-4 py-3 font-medium text-muted-foreground">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {factChecks.map((fc) => (
                      <tr key={fc.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-1 py-1 align-top">
                          <RowCheckbox id={fc.id} label={`Cocher le fact-check ${fc.title}`} />
                        </td>
                        <td className="px-4 py-3 max-w-md">
                          <a
                            href={fc.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium hover:underline line-clamp-2 text-primary"
                          >
                            {fc.title}
                          </a>
                          <Link
                            href={`/admin/factchecks/${fc.id}/hatvp`}
                            prefetch={false}
                            className="inline-flex min-h-11 items-center text-xs text-primary hover:underline"
                          >
                            Références HATVP
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="outline">{fc.source}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          {isPendingVerdict(fc) ? (
                            <Link
                              href="/admin/factchecks/verdicts"
                              prefetch={false}
                              className="inline-flex min-h-11 items-center text-xs font-medium text-primary underline underline-offset-2"
                            >
                              Verdict à saisir
                            </Link>
                          ) : (
                            <VerdictSelect factcheckId={fc.id} currentRating={fc.verdictRating} />
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <PublicationStatusSelect
                            entityId={fc.id}
                            entityType="factcheck"
                            currentStatus={fc.publicationStatus}
                            onChange={updateFactcheckStatus}
                          />
                        </td>
                        <td className="px-4 py-3">
                          {fc.mentions.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {fc.mentions.map((m) => (
                                <span
                                  key={m.id}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full ${
                                    needsMentionReview(m)
                                      ? "bg-orange-50 border border-orange-200"
                                      : "bg-muted"
                                  }`}
                                >
                                  <Link
                                    href={`/politiques/${m.politician.slug}`}
                                    className="hover:underline"
                                    prefetch={false}
                                  >
                                    {m.politician.fullName}
                                  </Link>
                                  {needsMentionReview(m) && (
                                    <MentionReviewButton
                                      mentionId={m.id}
                                      matchedName={m.matchedName}
                                      politicianName={m.politician.fullName}
                                    />
                                  )}
                                  <ClaimantToggle mentionId={m.id} isClaimant={m.isClaimant} />
                                  <AdminDeleteButton
                                    endpoint={`/api/admin/factchecks/mentions/${m.id}`}
                                    label="Délier"
                                    confirmMessage={`Délier ${m.politician.fullName} de ce fact-check ?`}
                                    size="icon"
                                  />
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                          <AddMentionButton factcheckId={fc.id} />
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                          {formatDateShort(fc.publishedAt)}
                        </td>
                        <td className="px-4 py-3">
                          <AdminDeleteButton
                            endpoint={`/api/admin/factchecks/${fc.id}`}
                            confirmMessage={`Supprimer le fact-check "${fc.title.slice(0, 60)}..." et toutes ses mentions ?`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-muted-foreground">
                {hasFilters
                  ? "Aucun fact-check trouvé avec ces critères"
                  : "Aucun fact-check enregistré"}
              </div>
            )}
          </CardContent>
        </Card>
        <FactcheckBulkBar
          rows={factChecks.map((fc) => ({
            id: fc.id,
            publicationStatus: fc.publicationStatus,
            pendingVerdict: isPendingVerdict(fc),
          }))}
        />
      </BulkSelectionProvider>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            {total} résultat{total !== 1 ? "s" : ""} — page {page}/{totalPages}
          </p>
          <div className="flex items-center gap-1">
            {page > 1 && (
              <Link
                href={{
                  pathname: "/admin/factchecks",
                  query: { ...params, page: page - 1 },
                }}
                className="px-3 py-1.5 text-sm border border-border rounded-lg hover:bg-muted transition-colors"
              >
                Précédent
              </Link>
            )}
            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
              const pageNum = Math.max(1, Math.min(page - 2, totalPages - 4)) + i;
              if (pageNum > totalPages) return null;
              return (
                <Link
                  key={pageNum}
                  href={{
                    pathname: "/admin/factchecks",
                    query: { ...params, page: pageNum },
                  }}
                  className={`px-3 py-1.5 text-sm border rounded-lg transition-colors ${
                    pageNum === page
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-border hover:bg-muted"
                  }`}
                >
                  {pageNum}
                </Link>
              );
            })}
            {page < totalPages && (
              <Link
                href={{
                  pathname: "/admin/factchecks",
                  query: { ...params, page: page + 1 },
                }}
                className="px-3 py-1.5 text-sm border border-border rounded-lg hover:bg-muted transition-colors"
              >
                Suivant
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
