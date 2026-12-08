"use client";

import { useCallback } from "react";
import { Search } from "lucide-react";
import {
  SearchSuggestionsInput,
  type SearchSuggestionGroup,
} from "@/components/search/SearchSuggestionsInput";
import { useFilterParams } from "@/hooks/useFilterParams";
import { CHAMBER_LABELS } from "@/config/labels";
import { ROUTES } from "@/config/routes";
import { formatDate } from "@/lib/utils";
import type { Chamber } from "@/types";

interface Suggestions {
  scrutins: { slug: string; title: string; chamber: Chamber; votingDate: string }[];
}

/** Filters of /parlement/votes that scope the suggestions and ride along a free-text submit. */
export const VOTES_SUGGESTION_FILTER_KEYS = [
  "chamber",
  "result",
  "legislature",
  "theme",
  "type",
  "filter",
] as const;

/**
 * Free-text search of the votes listing with suggestions, scoped to the active filters. A scrutin
 * opens its page; Enter without a choice, or the button, submits the search.
 */
export function VotesSearchInput({ id, value }: { id: string; value: string }) {
  const { searchParams, updateParams } = useFilterParams();
  const filters = new URLSearchParams();
  for (const key of VOTES_SUGGESTION_FILTER_KEYS) {
    const v = searchParams.get(key);
    if (v) filters.set(key, v);
  }
  const query = filters.toString();
  const mapSuggestions = useCallback(
    (data: Suggestions): SearchSuggestionGroup[] =>
      data.scrutins.length > 0
        ? [
            {
              label: "Scrutins",
              options: data.scrutins.map((s) => ({
                href: ROUTES.voteDetail(s.slug),
                label: s.title,
                detail: `${CHAMBER_LABELS[s.chamber]}, ${formatDate(s.votingDate)}`,
              })),
            },
          ]
        : [],
    []
  );

  return (
    <form
      action={ROUTES.votes}
      method="get"
      className="min-w-0 flex-1 md:min-w-[260px]"
      onSubmit={(e) => {
        e.preventDefault();
        const search = String(new FormData(e.currentTarget).get("search") ?? "").trim();
        updateParams({ search }, { mode: "replace" });
      }}
    >
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted-foreground">
        Rechercher un scrutin
      </label>
      {[...filters].map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {searchParams.get("sort") && (
        <input type="hidden" name="sort" value={searchParams.get("sort")!} />
      )}
      <div className="flex gap-2">
        <SearchSuggestionsInput
          key={value}
          id={id}
          defaultValue={value}
          endpoint={`/api/search/votes${query ? `?${query}` : ""}`}
          mapSuggestions={mapSuggestions}
          placeholder="Ex. : retraites, budget"
          inputClassName="h-11 w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        />
        <button
          type="submit"
          className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          <Search className="h-4 w-4 sm:hidden" aria-hidden="true" />
          <span className="max-sm:sr-only">Rechercher</span>
        </button>
      </div>
    </form>
  );
}
