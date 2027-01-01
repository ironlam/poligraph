import { AlertTriangle, CalendarClock } from "lucide-react";
import type { ParliamentaryPeriod } from "@/config/parliamentary-calendar";
import { cn } from "@/lib/utils";

/**
 * Activity card on the right of the Parlement banner, the counterpart of the Fact-checks
 * `CorpusBar`: the figures a reader looks for first, and the state of the session when it stops
 * the votes. It replaces the notice that sat under the banner: a plain recess (no vote for a few
 * days) shows nothing more, the date of the last vote already says it.
 */
export function ParlementActivite({
  totalScrutins,
  totalDossiers,
  lastDate,
  period,
  className,
}: {
  totalScrutins: number;
  totalDossiers: number;
  lastDate: Date | null;
  period: ParliamentaryPeriod | null;
  className?: string;
}) {
  const fmt = (n: number) => n.toLocaleString("fr-FR");
  // Short month: the long form wrapped on two lines in a third of the card.
  const lastDateLabel = lastDate?.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/Paris",
  });
  // A dissolution or an election stops the work of the chambers: the reader must not miss it.
  const alert = period?.type === "dissolution" || period?.type === "electoral";
  const PeriodIcon = alert ? AlertTriangle : CalendarClock;

  return (
    <div className={cn("rounded-2xl border border-white/20 bg-white/5 px-4 py-3.5", className)}>
      <p className="text-[13px] font-bold text-white/85">Activité suivie</p>
      <dl className="mt-2.5 grid grid-cols-3 gap-3">
        <div className="flex flex-col-reverse">
          <dt className="text-xs text-white/85">scrutins</dt>
          <dd className="font-display text-xl font-extrabold tabular-nums">{fmt(totalScrutins)}</dd>
        </div>
        <div className="flex flex-col-reverse">
          <dt className="text-xs text-white/85">dossiers législatifs</dt>
          <dd className="font-display text-xl font-extrabold tabular-nums">{fmt(totalDossiers)}</dd>
        </div>
        {lastDateLabel && (
          <div className="flex flex-col-reverse">
            <dt className="text-xs text-white/85">dernier scrutin</dt>
            <dd className="font-display text-xl font-extrabold">{lastDateLabel}</dd>
          </div>
        )}
      </dl>
      {period && period.type !== "recess" && (
        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-white/85">
          <PeriodIcon
            className={cn("mt-0.5 h-4 w-4 shrink-0", alert ? "text-amber-300" : "text-white/85")}
            aria-hidden="true"
          />
          {period.message}
        </p>
      )}
    </div>
  );
}
