"use client";

import { useCallback } from "react";
import { Search } from "lucide-react";
import {
  SearchSuggestionsInput,
  type SearchSuggestionGroup,
} from "@/components/search/SearchSuggestionsInput";
import { formatDate } from "@/lib/utils";

interface Suggestions {
  people: { slug: string; fullName: string; party: string | null }[];
  factChecks: { slug: string; title: string; source: string; publishedAt: string }[];
}

/** Filters of /factchecks carried by the suggestions and by a chosen person. */
export const FACTCHECK_SUGGESTION_FILTER_KEYS = [
  "source",
  "verdict",
  "politician",
  "directOnly",
] as const;

function filterParams(filters: Record<string, string>, extra: Record<string, string> = {}) {
  const params = new URLSearchParams();
  for (const key of FACTCHECK_SUGGESTION_FILTER_KEYS) {
    const value = extra[key] ?? filters[key];
    if (value) params.set(key, value);
  }
  return params.toString();
}

/**
 * Free-text search of /factchecks with suggestions. A fact-check opens its page; a person opens
 * the listing filtered on them, so the outlet, verdict and direct-claims filters stay applied
 * (the person's landing page has none of them). Enter without a choice submits the search.
 */
export function FactChecksSearchInput({
  id,
  value,
  filters,
  onSearch,
}: {
  id: string;
  value: string;
  filters: Record<string, string>;
  onSearch: (value: string) => void;
}) {
  const params = filterParams(filters);
  const mapSuggestions = useCallback(
    (data: Suggestions): SearchSuggestionGroup[] =>
      [
        {
          label: "Personnes",
          options: data.people.map((p) => ({
            href: `/factchecks?${filterParams(Object.fromEntries(new URLSearchParams(params)), { politician: p.slug })}`,
            label: p.fullName,
            detail: p.party
              ? `${p.party}, voir ses vérifications avec ces filtres`
              : "Voir ses vérifications avec ces filtres",
          })),
        },
        {
          label: "Vérifications",
          options: data.factChecks.map((fc) => ({
            href: `/factchecks/${fc.slug}`,
            label: fc.title,
            detail: `${fc.source}, ${formatDate(fc.publishedAt)}`,
          })),
        },
      ].filter((g) => g.options.length > 0),
    [params]
  );

  return (
    <form
      action="/factchecks"
      method="get"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(String(new FormData(e.currentTarget).get("search") ?? "").trim());
      }}
    >
      <label
        htmlFor={id}
        className="mb-1 block text-xs font-medium text-muted-foreground max-sm:sr-only"
      >
        Rechercher une déclaration
      </label>
      {FACTCHECK_SUGGESTION_FILTER_KEYS.filter((k) => filters[k]).map((k) => (
        <input key={k} type="hidden" name={k} value={filters[k]} />
      ))}
      <div className="flex gap-2">
        <SearchSuggestionsInput
          key={value}
          id={id}
          defaultValue={value}
          endpoint={`/api/search/factchecks${params ? `?${params}` : ""}`}
          mapSuggestions={mapSuggestions}
          placeholder="Sujet, chiffre, citation, nom"
          inputClassName="h-11 w-full rounded-lg border border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        />
        <button
          type="submit"
          className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          <Search className="h-4 w-4 sm:hidden" aria-hidden="true" />
          <span className="max-sm:sr-only">Rechercher</span>
        </button>
      </div>
    </form>
  );
}
