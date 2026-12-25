import {
  FRESHNESS_STATUS_LABELS,
  type DataFreshnessReport,
  type DatasetFreshness,
  type FreshnessStatus,
} from "@/config/data-freshness";

const DAY = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const INSTANT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

/** `AAAA-MM-JJ` is a calendar day: read it in UTC so no timezone shifts it. */
function formatDay(isoDay: string | null): string {
  if (!isoDay) return "Non disponible";
  return DAY.format(new Date(`${isoDay}T00:00:00Z`));
}

function formatInstant(iso: string | null): string {
  if (!iso) return "Non publiée";
  return INSTANT.format(new Date(iso));
}

const STATUS_CLASSES: Record<FreshnessStatus, string> = {
  on_schedule: "border-primary text-primary",
  late: "border-destructive text-destructive",
  not_tracked: "border-border text-muted-foreground",
};

function StatusBadge({ status }: { status: FreshnessStatus }) {
  return (
    <span
      className={`inline-flex min-h-6 items-center rounded-full border px-2.5 text-xs font-bold ${STATUS_CLASSES[status]}`}
    >
      {FRESHNESS_STATUS_LABELS[status]}
    </span>
  );
}

function DatasetCard({ dataset }: { dataset: DatasetFreshness }) {
  return (
    <li className="rounded-lg border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{dataset.label}</h3>
        <StatusBadge status={dataset.status} />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">Cadence prévue</dt>
        <dd>{dataset.cadence}</dd>
        <dt className="text-muted-foreground">Dernière synchro réussie</dt>
        <dd>
          {dataset.lastSuccessfulSync ? (
            <time dateTime={dataset.lastSuccessfulSync}>
              {formatInstant(dataset.lastSuccessfulSync)}
            </time>
          ) : (
            formatInstant(null)
          )}
        </dd>
        <dt className="text-muted-foreground">Dernière modification</dt>
        <dd>
          {dataset.lastContentChange ? (
            <time dateTime={dataset.lastContentChange}>{formatDay(dataset.lastContentChange)}</time>
          ) : (
            formatDay(null)
          )}
        </dd>
        {dataset.latestItemDate && (
          <>
            <dt className="text-muted-foreground">Données jusqu{"'"}au</dt>
            <dd>
              <time dateTime={dataset.latestItemDate}>{formatDay(dataset.latestItemDate)}</time>
            </dd>
          </>
        )}
      </dl>
    </li>
  );
}

export function DataFreshness({ report }: { report: DataFreshnessReport }) {
  return (
    <div className="space-y-4">
      <ul className="grid gap-4 sm:grid-cols-2">
        {report.datasets.map((dataset) => (
          <DatasetCard key={dataset.id} dataset={dataset} />
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        Relevé du <time dateTime={report.generatedAt}>{formatInstant(report.generatedAt)}</time>,
        recalculé au plus une fois par heure. « Non suivie » : le jeu n{"'"}a pas de passage
        automatique dont la réussite est enregistrée (validation humaine fiche par fiche, tâche
        hebdomadaire ou passage sans marqueur de réussite).
      </p>
    </div>
  );
}
