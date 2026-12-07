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
import { formatDateShort } from "@/lib/utils";
import { updateFactcheckStatus } from "../actions";

/**
 * Queue of the fact-checks read from a newsroom's RSS feed. A feed gives a title, a link and a
 * date: the verified statement and the verdict are copied here from the article before anything
 * is published. An article that is not a verification of a politician's statement is rejected
 * with the status select, which also keeps the sync from bringing it back.
 */

const PAGE_SIZE = 20;
const QUEUE_WHERE = { ...PENDING_VERDICT_WHERE, publicationStatus: "DRAFT" } as const;

function queueLabel(total: number): string {
  if (total > 1) return `${total} articles lus`;
  return `${total} article lu`;
}

interface PageProps {
  searchParams: Promise<{ page?: string }>;
}

export default async function FactcheckVerdictsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const total = await db.factCheck.count({ where: QUEUE_WHERE });
  const page = clampPage(parsePageParam(params.page), total, PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const rows = await db.factCheck.findMany({
    where: QUEUE_WHERE,
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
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
              href={`/admin/factchecks/verdicts?page=${page - 1}`}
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
              href={`/admin/factchecks/verdicts?page=${page + 1}`}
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
