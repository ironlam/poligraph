import Link from "next/link";
import { db } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { AdminDeleteButton } from "@/components/admin/AdminDeleteButton";
import { AddMentionButton, ClaimantToggle } from "@/components/admin/FactcheckActions";
import { FactcheckVerdictForm } from "@/components/admin/FactcheckVerdictForm";
import { PublicationStatusSelect } from "@/components/admin/PublicationStatusSelect";
import { isAllowedFactCheckSource } from "@/lib/api/public-contract";
import { clampPage, parsePageParam } from "@/lib/data/query-params";
import { PENDING_VERDICT_WHERE } from "@/lib/factchecks/pending-verdict";
import { orderVerdictQueue, pendingByPolitician } from "@/lib/factchecks/verdict-queue";
import { formatDateShort } from "@/lib/utils";
import { updateFactcheckStatus } from "../actions";

/**
 * Queue of the fact-checks read from a newsroom's RSS feed. A feed gives a title, a link and a
 * date: the verified statement and the verdict are copied here from the article before anything
 * is published. An article that is not a verification of a politician's statement is rejected
 * with the status select, which also keeps the sync from bringing it back.
 *
 * Order and filter follow where the backlog is, see `orderVerdictQueue`: the queue is read once
 * with its links, ordered here, and the rows of the page are then read by id.
 *
 * Supported volume: `QUEUE_CEILING` drafts (50 were waiting on 2026-12-19). The read is bounded
 * to the oldest ones, so a backlog that outgrows the ceiling costs no more per request; the page
 * then says that the newest articles are not ranked yet, and they enter as the oldest are
 * handled. Beyond that volume the per-person count belongs in SQL.
 */

const PAGE_SIZE = 20;
const QUEUE_CEILING = 500;
/** People offered as a filter: those with the largest backlog, from two articles up. */
const PEOPLE_SHOWN = 8;
const QUEUE_WHERE = { ...PENDING_VERDICT_WHERE, publicationStatus: "DRAFT" } as const;

function queueLabel(total: number): string {
  if (total > 1) return `${total} articles lus`;
  return `${total} article lu`;
}

interface PageProps {
  searchParams: Promise<{ page?: string; politician?: string }>;
}

function queueHref(page: number, politician: string | undefined): string {
  const query = new URLSearchParams();
  if (politician) query.set("politician", politician);
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return qs ? `/admin/factchecks/verdicts?${qs}` : "/admin/factchecks/verdicts";
}

export default async function FactcheckVerdictsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const total = await db.factCheck.count({ where: QUEUE_WHERE });
  const queue = await db.factCheck.findMany({
    where: QUEUE_WHERE,
    orderBy: [{ publishedAt: "asc" }, { id: "asc" }],
    take: QUEUE_CEILING,
    select: {
      id: true,
      publishedAt: true,
      mentions: {
        select: { politicianId: true, politician: { select: { slug: true, fullName: true } } },
      },
    },
  });
  const entries = queue.map((fc) => ({
    id: fc.id,
    publishedAt: fc.publishedAt,
    politicianIds: fc.mentions.map((m) => m.politicianId),
    slugs: fc.mentions.map((m) => m.politician.slug),
  }));
  const counts = pendingByPolitician(entries);
  const identities = new Map(
    queue.flatMap((fc) => fc.mentions.map((m) => [m.politicianId, m.politician] as const))
  );
  const people = [...counts]
    .filter(([, count]) => count > 1)
    .map(([id, count]) => ({ ...identities.get(id)!, count }))
    .sort((a, b) => b.count - a.count || a.fullName.localeCompare(b.fullName, "fr"))
    .slice(0, PEOPLE_SHOWN);

  // An unknown slug filters nothing out rather than showing an empty queue.
  const politician = entries.some((e) => e.slugs.includes(params.politician ?? ""))
    ? params.politician
    : undefined;
  const ordered = orderVerdictQueue(
    politician ? entries.filter((e) => e.slugs.includes(politician)) : entries,
    counts
  );
  const page = clampPage(parsePageParam(params.page), ordered.length, PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const pageIds = ordered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((e) => e.id);

  const unordered = await db.factCheck.findMany({
    where: { id: { in: pageIds }, ...QUEUE_WHERE },
    select: {
      id: true,
      title: true,
      source: true,
      sourceUrl: true,
      publishedAt: true,
      publicationStatus: true,
      mentions: {
        select: {
          id: true,
          isClaimant: true,
          politician: { select: { fullName: true } },
        },
      },
    },
  });
  const rank = new Map(pageIds.map((id, i) => [id, i]));
  const rows = unordered.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/factchecks" className="text-sm text-muted-foreground hover:underline">
          Fact-checks
        </Link>
        <h1 className="text-2xl font-display font-bold tracking-tight">Verdicts à saisir</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          {queueLabel(total)} dans le flux RSS d{"'"}une rédaction, sans verdict. Ouvrez l{"'"}
          article, recopiez la déclaration vérifiée et le verdict de la rédaction, puis publiez. Si
          l{"'"}article n{"'"}est pas une vérification, passez-le en « Rejeté ».
        </p>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Les articles qui nomment la personne ayant le plus d{"'"}articles en attente viennent en
          premier, puis les plus anciens. Avant de publier, fixez le rôle de chaque personne liée :
          « auteur » si la déclaration vérifiée est la sienne, « Délier » si l{"'"}article ne fait
          que la citer.
        </p>
        {total > queue.length && (
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Seuls les {queue.length} articles les plus anciens sont classés ici. Les suivants
            entreront dans la file à mesure que ceux-ci seront traités.
          </p>
        )}
        {people.length > 0 && (
          <nav aria-label="Filtrer par personne" className="mt-2 flex flex-wrap gap-2 text-sm">
            {politician && (
              <Link
                href={queueHref(1, undefined)}
                className="inline-flex min-h-11 items-center rounded-md border px-3 hover:bg-muted"
              >
                Toute la file ({total})
              </Link>
            )}
            {people.map((p) => (
              <Link
                key={p.slug}
                href={queueHref(1, p.slug)}
                aria-current={politician === p.slug ? "page" : undefined}
                className="inline-flex min-h-11 items-center rounded-md border px-3 hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
              >
                {p.fullName} ({p.count})
              </Link>
            ))}
          </nav>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-muted-foreground">Aucun verdict à saisir.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {rows.map((fc) => (
            <li key={fc.id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="outline">{fc.source}</Badge>
                <span>{formatDateShort(fc.publishedAt)}</span>
                <PublicationStatusSelect
                  entityId={fc.id}
                  entityType="factcheck"
                  currentStatus={fc.publicationStatus}
                  onChange={updateFactcheckStatus}
                />
              </div>
              <a
                href={fc.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2"
              >
                {fc.title}
              </a>
              <div className="flex flex-wrap items-center gap-1.5">
                {fc.mentions.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs"
                  >
                    {m.politician.fullName}
                    <ClaimantToggle mentionId={m.id} isClaimant={m.isClaimant} />
                    <AdminDeleteButton
                      endpoint={`/api/admin/factchecks/mentions/${m.id}`}
                      label="Délier"
                      confirmMessage={`Délier ${m.politician.fullName} de ce fact-check ?`}
                      size="icon"
                    />
                  </span>
                ))}
                <AddMentionButton factcheckId={fc.id} />
              </div>
              <FactcheckVerdictForm
                factcheckId={fc.id}
                canPublish={isAllowedFactCheckSource(fc.source)}
              />
            </li>
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <nav aria-label="Pagination" className="flex items-center gap-3 text-sm">
          {page > 1 && (
            <Link
              href={queueHref(page - 1, politician)}
              className="inline-flex min-h-11 items-center rounded-md border px-3 hover:bg-muted"
            >
              Précédent
            </Link>
          )}
          <span className="text-muted-foreground">
            Page {page}/{totalPages}
          </span>
          {page < totalPages && (
            <Link
              href={queueHref(page + 1, politician)}
              className="inline-flex min-h-11 items-center rounded-md border px-3 hover:bg-muted"
            >
              Suivant
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
