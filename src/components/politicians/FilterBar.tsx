"use client";

import { useEffect } from "react";
import { cn } from "@/lib/utils";
import { useFilterParams } from "@/hooks/useFilterParams";
import { SelectFilter } from "@/components/filters";
import { Spinner } from "@/components/ui/spinner";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { politiquesSortParam, type SortOption } from "@/config/politiques-sort";

export type { SortOption };
export type MandateFilter =
  | ""
  | "depute"
  | "senateur"
  | "depute_europeen"
  | "gouvernement"
  | "dirigeants"
  | "maire";
const SORT_OPTIONS: Record<SortOption, string> = {
  prominence: "Notoriété",
  alpha: "A - Z",
  "alpha-desc": "Z - A",
  recent: "Plus récents",
};

const MANDATE_OPTIONS: Record<MandateFilter, string> = {
  "": "Tous les mandats",
  depute: "Députés",
  senateur: "Sénateurs",
  depute_europeen: "Eurodéputés",
  gouvernement: "Gouvernement",
  dirigeants: "Dirigeants de parti",
  maire: "Maires",
};

interface FilterBarProps {
  currentSort: SortOption;
  currentMandate: MandateFilter;
  currentConviction: boolean;
  convictionCount: number;
  currentFinancing: boolean;
  financingCount: number;
  counts: {
    deputes: number;
    senateurs: number;
    eurodeputes: number;
    gouvernement: number;
    dirigeants: number;
    maires: number;
  };
  onLoadingChange?: (loading: boolean) => void;
  /** Below sm, hides the conviction filters: the parent folds them with the party filter. */
  secondaryFolded?: boolean;
}

export function FilterBar({
  currentSort,
  currentMandate,
  currentConviction,
  convictionCount,
  currentFinancing,
  financingCount,
  counts,
  onLoadingChange,
  secondaryFolded = false,
}: FilterBarProps) {
  const { isPending, updateParams } = useFilterParams();

  // Propagate loading state to parent when transition starts
  useEffect(() => {
    onLoadingChange?.(isPending);
  }, [isPending, onLoadingChange]);

  const sortOptions = (Object.entries(SORT_OPTIONS) as [SortOption, string][]).map(
    ([value, label]) => ({ value, label })
  );

  const mandateOptions = (Object.entries(MANDATE_OPTIONS) as [MandateFilter, string][]).map(
    ([value, label]) => {
      const count =
        value === "depute"
          ? counts.deputes
          : value === "senateur"
            ? counts.senateurs
            : value === "depute_europeen"
              ? counts.eurodeputes
              : value === "gouvernement"
                ? counts.gouvernement
                : value === "dirigeants"
                  ? counts.dirigeants
                  : value === "maire"
                    ? counts.maires
                    : null;
      return {
        value,
        label: count !== null ? `${label} (${count})` : label,
      };
    }
  );

  return (
    <div className="relative flex flex-col sm:flex-row flex-wrap items-start sm:items-center gap-3 sm:gap-4">
      {/* Sort and mandate share one line below sm, label above the field: stacked, the two selects
          alone took a fifth of a phone screen. */}
      <div className="flex w-full gap-3 sm:contents">
        {/* Sort */}
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-none sm:flex-row sm:items-center sm:gap-2">
          <label
            htmlFor="sort-select"
            className="text-sm text-muted-foreground whitespace-nowrap flex items-center gap-1"
          >
            Tri:
            {currentSort === "prominence" && (
              <InfoTooltip
                term="prominence"
                side="bottom"
                label="classement par notoriété"
                href="/methodologie#classement-notoriete"
              />
            )}
          </label>
          <SelectFilter
            id="sort-select"
            value={currentSort}
            onChange={(v) => updateParams({ sort: politiquesSortParam(v) })}
            options={sortOptions}
            selectClassName="h-11 max-sm:w-full"
          />
        </div>

        {/* Mandate type filter */}
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-none sm:flex-row sm:items-center sm:gap-2">
          <label
            htmlFor="mandate-select"
            className="text-sm text-muted-foreground whitespace-nowrap"
          >
            Mandat:
          </label>
          <SelectFilter
            id="mandate-select"
            value={currentMandate}
            onChange={(v) => updateParams({ mandate: v })}
            options={mandateOptions}
            selectClassName="h-11 max-sm:w-full"
          />
        </div>
      </div>

      {/* Conviction filters: probité et financement politique, cumulés en « l'un ou l'autre » */}
      <label
        htmlFor="conviction-toggle"
        className={cn(
          "flex items-center gap-2 min-h-11 text-sm text-muted-foreground cursor-pointer sm:whitespace-nowrap",
          secondaryFolded && "max-sm:hidden"
        )}
        title="Condamnation définitive pour atteinte à la probité"
      >
        <input
          id="conviction-toggle"
          type="checkbox"
          checked={currentConviction}
          onChange={(e) => updateParams({ conviction: e.target.checked ? "true" : "" })}
          className="h-4 w-4 rounded border-input accent-primary cursor-pointer"
        />
        Condamnés pour atteinte à la probité ({convictionCount})
      </label>
      <label
        htmlFor="financing-toggle"
        className={cn(
          "flex items-center gap-2 min-h-11 text-sm text-muted-foreground cursor-pointer sm:whitespace-nowrap",
          secondaryFolded && "max-sm:hidden"
        )}
        title="Condamnation définitive pour financement illégal de campagne ou de parti"
      >
        <input
          id="financing-toggle"
          type="checkbox"
          checked={currentFinancing}
          onChange={(e) => updateParams({ financing: e.target.checked ? "true" : "" })}
          className="h-4 w-4 rounded border-input accent-primary cursor-pointer"
        />
        Condamnés pour financement politique illégal ({financingCount})
      </label>

      {/* Loading indicator — at the end so it doesn't displace filters */}
      {isPending && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground animate-in fade-in-0">
          <Spinner className="h-3.5 w-3.5" />
        </div>
      )}
    </div>
  );
}
