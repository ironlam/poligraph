import type { ElectionAnnuleeVue } from "@/lib/data/territoire-annulation";
import { formatDate } from "@/lib/utils";

/**
 * Notice of an annulled municipal election (#1662), above what the election produced. Facts of
 * the decision only: the court, the date, whether it is final, the partial election, the source.
 */
export function ElectionAnnuleeNotice({
  annulation,
  className = "",
}: {
  annulation: ElectionAnnuleeVue;
  className?: string;
}) {
  const { source } = annulation;
  return (
    <div
      role="note"
      className={`rounded-xl border border-warning-border bg-warning p-4 text-sm text-warning-foreground ${className}`}
    >
      <p className="font-semibold">Élection annulée</p>
      <p className="mt-1">
        {annulation.electionLabel} : élection annulée le {formatDate(annulation.decisionDate)} (
        {annulation.juridiction}).
      </p>
      {annulation.definitive ? (
        <p className="mt-1">
          Les résultats et la composition du conseil issus de cette élection ne décrivent plus la
          commune.
        </p>
      ) : (
        <p className="mt-1">Cette décision n{"'"}est pas définitive.</p>
      )}
      {annulation.partielle && (
        <p className="mt-1">Élection partielle : {formatDate(annulation.partielle)}.</p>
      )}
      <p className="mt-2">
        Source :{" "}
        {source.url ? (
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-medium underline underline-offset-2"
          >
            {source.label}
            <span className="sr-only"> (nouvel onglet)</span>
          </a>
        ) : (
          source.label
        )}
      </p>
    </div>
  );
}
