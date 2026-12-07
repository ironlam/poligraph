"use client";

import { useCallback, useState } from "react";
import {
  SearchSuggestionsInput,
  type SearchSuggestionGroup,
} from "@/components/search/SearchSuggestionsInput";
import { BandeauFilterForm } from "@/components/ui/BandeauFilterForm";
import { buildRetourParam } from "@/lib/affairs/listing-return";

interface Suggestions {
  people: { slug: string; fullName: string }[];
  affairs: { slug: string; title: string; fullName: string; situation: string }[];
  dossiers: { slug: string; title: string }[];
}

function AffairesSearchField({
  id,
  value = "",
  filters,
  banner = false,
}: {
  id: string;
  value?: string;
  filters: Record<string, string>;
  banner?: boolean;
}) {
  const params = buildRetourParam({ ...filters, search: "", page: "" });
  const mapSuggestions = useCallback(
    (data: Suggestions): SearchSuggestionGroup[] =>
      [
        {
          label: "Personnes",
          options: data.people.map((p) => ({
            href: `/affaires?${buildRetourParam({ ...Object.fromEntries(new URLSearchParams(params)), search: "", personne: p.slug })}`,
            label: p.fullName,
            detail: "Voir ses affaires documentées avec ces filtres",
          })),
        },
        {
          label: "Affaires",
          options: data.affairs.map((a) => ({
            href: `/affaires/${a.slug}`,
            label: a.title,
            detail: `${a.fullName}, ${a.situation}`,
          })),
        },
        {
          label: "Dossiers communs",
          options: data.dossiers.map((d) => ({
            href: `/affaires/dossiers/${d.slug}`,
            label: d.title,
            detail: "Voir la procédure commune et les situations individuelles",
          })),
        },
      ].filter((g) => g.options.length > 0),
    [params]
  );

  return (
    <SearchSuggestionsInput
      key={value}
      id={id}
      defaultValue={value}
      endpoint={`/api/search/affaires${params ? `?${params}` : ""}`}
      mapSuggestions={mapSuggestions}
      placeholder="Nom, affaire, dossier"
      notice="Toute personne est présumée innocente tant qu’elle n’a pas été définitivement condamnée."
      inputClassName={
        banner
          ? "min-h-11 w-full rounded-lg bg-transparent px-3 text-base text-neutral-900 placeholder:text-neutral-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          : "min-h-11 w-full rounded-md border border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      }
    />
  );
}

export function AffairesBandeauFilterForm(props: React.ComponentProps<typeof BandeauFilterForm>) {
  const [filters, setFilters] = useState<Record<string, string>>({});
  return (
    <div
      onChange={(e) => {
        if (e.target instanceof HTMLSelectElement) {
          const { name, value } = e.target;
          setFilters((previous) => ({ ...previous, [name]: value }));
        }
      }}
    >
      <BandeauFilterForm
        {...props}
        searchInput={
          <AffairesSearchField id={`${props.idPrefix}-search`} filters={filters} banner />
        }
      />
    </div>
  );
}

export function AffairesSearchInput({
  id,
  value,
  filters,
  onSearch,
  className,
}: {
  id: string;
  value: string;
  filters: Record<string, string>;
  onSearch: (value: string) => void;
  className?: string;
}) {
  return (
    <form
      action="/affaires"
      method="get"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(String(new FormData(e.currentTarget).get("search") ?? "").trim());
      }}
    >
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted-foreground">
        Recherche
      </label>
      {Object.entries(filters)
        .filter(([k, v]) => k !== "search" && k !== "page" && v)
        .map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
      <div className="flex gap-2">
        <AffairesSearchField id={id} value={value} filters={filters} />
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
