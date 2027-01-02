import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AffairMonitoringActions } from "@/components/admin/AffairMonitoringActions";
import { Badge } from "@/components/ui/badge";
import { AFFAIR_STATUS_LABELS } from "@/config/labels";
import { parisDay } from "@/lib/affairs/monitoring/cadence";
import { NEEDS_HUMAN_LABELS, dayKey, dueLine } from "@/lib/affairs/monitoring/labels";
import {
  QUEUE_LIMIT,
  getMonitoringQueue,
  type MonitoringQueueRow,
} from "@/lib/data/affair-monitoring";
import { isAuthenticated } from "@/lib/auth";
import { formatDateShort } from "@/lib/utils";
import { canBatchNoChange } from "@/lib/affairs/monitoring/batch";
import {
  BulkSelectionProvider,
  RowCheckbox,
  SelectAllCheckbox,
} from "@/components/admin/bulk/BulkSelection";
import { NoChangeBatchBar } from "./NoChangeBatchBar";

export const dynamic = "force-dynamic";
// The batch « Rien de neuf » runs one short transaction per affair, up to BULK_MAX of them.
export const maxDuration = 60;

function QueueRow({
  row,
  minDate,
  actions,
  batchable = false,
}: {
  row: MonitoringQueueRow;
  minDate: string;
  actions: boolean;
  /** The row can join a batch « Rien de neuf »: it gets a checkbox. */
  batchable?: boolean;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
      {actions && (
        <div className="w-11 shrink-0">
          {batchable && <RowCheckbox id={row.affairId} label={`Cocher ${row.title}`} />}
        </div>
      )}
      <div className="flex min-w-0 flex-[2_1_16rem] flex-wrap items-center gap-x-3 gap-y-1">
        {row.reason && <Badge variant="destructive">{NEEDS_HUMAN_LABELS[row.reason]}</Badge>}
        <div className="min-w-0">
          <Link
            href={`/admin/affaires/${row.affairId}`}
            className="inline-flex min-h-11 items-center font-medium text-primary hover:underline"
          >
            {row.title}
          </Link>
          <p className="text-xs text-muted-foreground">
            {row.publicId ? `${row.publicId} · ` : ""}
            {row.politicianName} · {AFFAIR_STATUS_LABELS[row.status]}
          </p>
        </div>
      </div>
      <div className="flex-[1_1_12rem] text-sm">
        <p>
          Vérifier le{" "}
          <time dateTime={dayKey(row.nextReviewAt)}>{formatDateShort(row.nextReviewAt)}</time>
        </p>
        <p className="text-xs text-muted-foreground">{dueLine(row.dueReason, row.dateOrigin)}</p>
        {row.dueNote && <p className="text-xs text-muted-foreground">{row.dueNote}</p>}
        {row.pendingProposalId && (
          <Link
            href="/admin/affaires/propositions?status=PENDING"
            className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
          >
            Proposition en attente
          </Link>
        )}
      </div>
      {actions && <AffairMonitoringActions affairId={row.affairId} minDate={minDate} />}
    </li>
  );
}

export default async function AdminMonitoringQueuePage() {
  if (!(await isAuthenticated())) redirect("/admin/login");

  const { toHandle, upcoming, toHandleTotal, upcomingTotal } = await getMonitoringQueue();
  const today = parisDay(new Date());
  const tomorrow = dayKey(new Date(today.getTime() + 24 * 60 * 60 * 1000));
  const batchableIds = new Set(
    toHandle
      .filter((row) =>
        canBatchNoChange({
          active: true,
          nextReviewAt: row.nextReviewAt,
          dueReason: row.dueReason,
          dateOrigin: row.dateOrigin,
          flaggedReason: row.flaggedReason,
          hasPendingProposal: row.pendingProposalId !== null,
          today,
        })
      )
      .map((row) => row.affairId)
  );

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="Échéances des affaires"
        description="Affaires publiées dont la situation est à vérifier ou dont la prochaine vérification approche."
      />

      <section aria-labelledby="handle-title" className="space-y-3">
        <h2 id="handle-title" className="font-display text-lg font-semibold">
          À traiter
        </h2>
        {toHandleTotal > toHandle.length && (
          <p className="text-sm text-muted-foreground">
            {QUEUE_LIMIT} premières sur {toHandleTotal}
          </p>
        )}
        {toHandle.length === 0 ? (
          <p className="text-sm text-muted-foreground">Rien à traiter aujourd{"'"}hui.</p>
        ) : (
          <BulkSelectionProvider selectableIds={[...batchableIds]}>
            {batchableIds.size > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                <SelectAllCheckbox label={`Tout cocher (${batchableIds.size})`} />
                <span>
                  Revues de routine arrivées à échéance. Les affaires signalées, à date annoncée, à
                  date fixée à la main ou avec une proposition en attente restent à traiter une par
                  une.
                </span>
              </div>
            )}
            <ul className="divide-y rounded-md border">
              {toHandle.map((row) => (
                <QueueRow
                  key={row.affairId}
                  row={row}
                  minDate={tomorrow}
                  actions
                  batchable={batchableIds.has(row.affairId)}
                />
              ))}
            </ul>
            <NoChangeBatchBar />
          </BulkSelectionProvider>
        )}
      </section>

      <section aria-labelledby="upcoming-title" className="space-y-3">
        <h2 id="upcoming-title" className="font-display text-lg font-semibold">
          À venir (14 jours)
        </h2>
        {upcomingTotal > upcoming.length && (
          <p className="text-sm text-muted-foreground">
            {QUEUE_LIMIT} premières sur {upcomingTotal}
          </p>
        )}
        {upcoming.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucune vérification prévue dans les 14 jours.
          </p>
        ) : (
          <ul className="divide-y rounded-md border">
            {upcoming.map((row) => (
              <QueueRow key={row.affairId} row={row} minDate={tomorrow} actions={false} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
