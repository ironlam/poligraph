import { ActionLink } from "@/components/ui/ActionLink";
import type { ReactNode } from "react";
import { Landmark } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";
import { Fold } from "@/components/ui/Fold";
import { DataProvenance } from "./DataProvenance";
import { HubStats } from "./HubStats";

interface HubCorpusStateProps {
  electionTitle: string;
  round1Date: Date | null;
  round2Date: Date | null;
  dateConfirmed: boolean;
  verifiedMeasureCount: number;
  themeCount: number;
  comparableThemeCount: number;
  lastReviewedAt: Date | null;
  calendarLink: ReactNode;
}

export function HubCorpusState({
  electionTitle,
  round1Date,
  round2Date,
  dateConfirmed,
  verifiedMeasureCount,
  themeCount,
  comparableThemeCount,
  lastReviewedAt,
  calendarLink,
}: HubCorpusStateProps) {
  const comparableLabel =
    comparableThemeCount === themeCount && themeCount > 0
      ? "toutes comparables"
      : `${comparableThemeCount} comparable${comparableThemeCount === 1 ? "" : "s"}`;

  return (
    <section aria-labelledby="hub-corpus" className="h-full">
      <Card className="h-full gap-4 rounded-2xl p-4 sm:p-5">
        <h2 id="hub-corpus" className="font-display text-xl font-bold tracking-tight">
          État du corpus
        </h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <HubStats verifiedMeasureCount={verifiedMeasureCount} lastReviewedAt={lastReviewedAt} />
          <div>
            <p className="font-display text-3xl font-extrabold tabular-nums tracking-tight text-primary">
              {themeCount}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground-strong">
              thématiques suivies, {comparableLabel}
            </p>
          </div>
          <div className="col-span-2 flex items-start gap-3 border-t border-border pt-4 sm:col-span-1 sm:border-t-0 sm:pt-0">
            <Landmark aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">{electionTitle}</p>
              {(round1Date !== null || round2Date !== null) && (
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground-strong">
                  {round1Date !== null && `1er tour le ${formatDate(round1Date)}`}
                  {round1Date !== null && round2Date !== null && " · "}
                  {round2Date !== null && `2d tour le ${formatDate(round2Date)}`}
                  {!dateConfirmed && " · dates non confirmées"}
                </p>
              )}
            </div>
            {calendarLink !== null && (
              <div className="shrink-0 [&>div>button]:min-h-11 [&>div>button]:min-w-11 [&>div>button]:justify-center [&>div>button]:px-3">
                {calendarLink}
              </div>
            )}
          </div>
        </div>
        <p className="border-t border-border pt-3 text-sm text-muted-foreground">
          Les compteurs décrivent le corpus Poligraph, pas la totalité de la campagne.
        </p>
        <div className="flex flex-wrap items-center gap-x-6">
          <ActionLink href="/elections/presidentielle-2027/themes">
            Couverture par thématique
          </ActionLink>
          {/* Folded: the sources are one tap away, the method page carries the detail. */}
          <Fold summary="D'où viennent les données" className="w-full sm:w-auto">
            <DataProvenance titled={false} />
          </Fold>
        </div>
      </Card>
    </section>
  );
}
