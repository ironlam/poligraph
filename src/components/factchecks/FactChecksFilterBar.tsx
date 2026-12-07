"use client";

import { useId, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useFilterParams } from "@/hooks/useFilterParams";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { sourceFilterOptions } from "./factchecks-filter-options";
import { PoliticianFilterAutocomplete } from "./PoliticianFilterAutocomplete";
import { PoliticianFilterBanner } from "./PoliticianFilterBanner";
import { FactChecksSearchInput } from "./FactChecksSearchInput";

interface PoliticianContext {
  fullName: string;
  slug: string;
  photoUrl: string | null;
  blobPhotoUrl: string | null;
  party: string | null;
  factcheckCount: number;
}

interface FactChecksFilterBarProps {
  currentFilters: {
    search: string;
    source: string;
    /** Carried by the search suggestions only: the scale pills set it. */
    verdict?: string;
    politician: string;
    directOnly: boolean;
  };
  sources: Array<{ name: string; count: number }>;
  politicianContext: PoliticianContext | null;
  /**
   * Below `sm`, start with the panel open. Set on a filtered or paged list, where the filters
   * were one tap away before the panel existed.
   */
  defaultOpen?: boolean;
}

/** 44 px fields and 16 px text: the shared inputs are 36 px tall, too small to tap. */
const fieldSizing = "[&_input[type=search]]:h-11 [&_input[type=search]]:text-base [&_input]:h-11";

const selectClassName =
  "h-11 w-full cursor-pointer rounded-lg border border-input bg-card px-3 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-ring";

/**
 * Search and filters of /factchecks (the verdict is filtered by the scale pills, not here).
 * Below `sm` the search and the Filtres button stick under the site header while the list scrolls,
 * and the other filters fold into a panel in the page flow. From `sm` every filter shows on one row.
 *
 * Below `sm` the wrappers are `display: contents`: a sticky box only sticks inside its parent, and
 * the parent has to be the whole list for the bar to stay up while it scrolls.
 */
export function FactChecksFilterBar({
  currentFilters,
  sources,
  politicianContext,
  defaultOpen = false,
}: FactChecksFilterBarProps) {
  const { isPending, updateParams } = useFilterParams();
  const panelId = useId();
  const activeCount =
    (currentFilters.source ? 1 : 0) +
    (currentFilters.politician ? 1 : 0) +
    (currentFilters.directOnly ? 1 : 0);
  const [open, setOpen] = useState(defaultOpen);
  // A pill or a page link navigates without remounting the bar, so useState keeps its first
  // value: follow the prop when it changes, the way a direct load of the same URL would render.
  const [shownFor, setShownFor] = useState(defaultOpen);
  if (shownFor !== defaultOpen) {
    setShownFor(defaultOpen);
    setOpen(defaultOpen);
  }

  return (
    <>
      <div
        role="search"
        className="max-sm:contents sm:grid sm:grid-cols-[2fr_1.4fr_1.2fr_auto] sm:items-end sm:gap-3 sm:rounded-2xl sm:border sm:bg-card sm:p-4"
      >
        <div className="sticky top-16 z-30 flex items-end gap-2 border-b bg-background px-4 py-3 sm:contents">
          <div className={cn("min-w-0 flex-1", fieldSizing)}>
            <FactChecksSearchInput
              id="search-factchecks"
              value={currentFilters.search}
              filters={{
                source: currentFilters.source,
                verdict: currentFilters.verdict ?? "",
                politician: currentFilters.politician,
                directOnly: currentFilters.directOnly ? "1" : "",
              }}
              onSearch={(v) => updateParams({ search: v })}
            />
          </div>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border bg-card px-3.5 text-sm font-bold sm:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Filtres
            {activeCount > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
                {activeCount}
                <span className="sr-only"> actif{activeCount > 1 ? "s" : ""}</span>
              </span>
            )}
          </button>
        </div>

        <div
          id={panelId}
          className={cn("sm:contents", open ? "grid gap-3 border-b px-4 py-3" : "max-sm:hidden")}
        >
          <div className={fieldSizing}>
            <PoliticianFilterAutocomplete onSelect={(slug) => updateParams({ politician: slug })} />
          </div>
          <div>
            <label
              htmlFor="source-factchecks"
              className="mb-1 block text-xs font-medium text-muted-foreground"
            >
              Rédaction
            </label>
            <select
              id="source-factchecks"
              value={currentFilters.source}
              onChange={(e) => updateParams({ source: e.target.value })}
              className={selectClassName}
            >
              {sourceFilterOptions(sources).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <label
            htmlFor="direct-only-factchecks"
            className="flex min-h-11 w-fit cursor-pointer items-center gap-2"
          >
            <input
              id="direct-only-factchecks"
              type="checkbox"
              checked={currentFilters.directOnly}
              onChange={(e) => updateParams({ directOnly: e.target.checked ? "1" : "" })}
              className="h-[18px] w-[18px] cursor-pointer rounded border-input text-primary focus:ring-ring"
            />
            <span className="text-sm">Propos directs seulement</span>
          </label>
        </div>
        {isPending && (
          <p
            className="flex items-center gap-2 px-4 py-2 text-sm text-muted-foreground sm:col-span-full sm:p-0"
            role="status"
          >
            <Spinner />
            Chargement…
          </p>
        )}
      </div>

      {politicianContext && (
        <div className="px-4 pt-3 sm:px-0">
          <PoliticianFilterBanner
            {...politicianContext}
            onDismiss={() => updateParams({ politician: "" })}
          />
        </div>
      )}
    </>
  );
}
