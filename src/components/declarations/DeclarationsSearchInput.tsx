"use client";

import { useCallback } from "react";
import {
  SearchSuggestionsInput,
  type SearchSuggestionGroup,
} from "@/components/search/SearchSuggestionsInput";
interface Suggestions {
  people: { slug: string; fullName: string; party: string | null; latestYear: number }[];
}

/** A chosen person opens the declarations tab of their profile; Enter alone filters the listing. */
export function DeclarationsSearchInput({
  id,
  value,
  partyFilter,
  sortOption,
  onSearch,
  className,
}: {
  id: string;
  value: string;
  partyFilter: string;
  sortOption: string;
  onSearch: (value: string) => void;
  className?: string;
}) {
  const mapSuggestions = useCallback(
    (data: Suggestions): SearchSuggestionGroup[] =>
      data.people.length
        ? [
            {
              label: "Élus déclarants",
              options: data.people.map((p) => ({
                href: `/politiques/${p.slug}?tab=patrimoine`,
                label: p.fullName,
                detail: [p.party, `dernière déclaration ${p.latestYear}`]
                  .filter(Boolean)
                  .join(", "),
              })),
            },
          ]
        : [],
    []
  );

  return (
    <form
      action="/declarations-et-patrimoine"
      method="get"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(String(new FormData(e.currentTarget).get("search") ?? "").trim());
      }}
    >
      <label htmlFor={id} className="sr-only">
        Rechercher un élu
      </label>
      {partyFilter && <input type="hidden" name="party" value={partyFilter} />}
      {sortOption && sortOption !== "portfolio" && (
        <input type="hidden" name="sort" value={sortOption} />
      )}
      <div className="flex gap-2">
        <SearchSuggestionsInput
          key={value}
          id={id}
          defaultValue={value}
          endpoint={`/api/search/declarations${partyFilter ? `?party=${encodeURIComponent(partyFilter)}` : ""}`}
          mapSuggestions={mapSuggestions}
          placeholder="Rechercher un élu..."
          inputClassName="min-h-11 w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        />
        <button
          type="submit"
          className="min-h-11 shrink-0 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Rechercher
        </button>
      </div>
    </form>
  );
}
