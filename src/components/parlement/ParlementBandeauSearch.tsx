"use client";

import { Search } from "lucide-react";
import { ROUTES } from "@/config/routes";
import {
  SearchSuggestionsInput,
  type SearchSuggestionGroup,
} from "@/components/search/SearchSuggestionsInput";

interface Suggestions {
  parlementaires: { slug: string; fullName: string; role: string }[];
  groupes: { slug: string; name: string; code: string; chamber: string }[];
  scrutins: { slug: string; title: string; votingDate: string }[];
  dossiers: { slug: string; title: string }[];
}

/** Flattens the families in display order; the order also drives keyboard navigation. */
export function suggestionGroups(s: Suggestions): SearchSuggestionGroup[] {
  return [
    {
      label: "Parlementaires",
      options: s.parlementaires.map((p) => ({
        href: `/politiques/${p.slug}/votes`,
        label: p.fullName,
        detail: `${p.role}, ses votes`,
      })),
    },
    {
      label: "Groupes",
      options: s.groupes.map((g) => ({
        href: ROUTES.groupeDetail(g.slug),
        label: g.name,
        detail: `${g.code}, ${g.chamber === "SENAT" ? "Sénat" : "Assemblée nationale"}`,
      })),
    },
    {
      label: "Scrutins",
      options: s.scrutins.map((v) => ({
        href: ROUTES.voteDetail(v.slug),
        label: v.title,
        detail: new Date(v.votingDate).toLocaleDateString("fr-FR", {
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
      })),
    },
    {
      label: "Dossiers",
      options: s.dossiers.map((d) => ({
        href: ROUTES.dossierDetail(d.slug),
        label: d.title,
        detail: "Dossier législatif",
      })),
    },
  ].filter((g) => g.options.length > 0);
}

export function ParlementBandeauSearch() {
  return (
    <form role="search" action={ROUTES.votes} method="get" className="w-full">
      {/* Read by screen readers only: the placeholder and the button already say what the field
          does, and a visible label cost a line of the banner. */}
      <label htmlFor="parlement-search" className="sr-only">
        Rechercher un parlementaire, un groupe ou un scrutin
      </label>
      <div className="flex items-stretch gap-2 rounded-xl bg-white p-1.5">
        <SearchSuggestionsInput
          id="parlement-search"
          endpoint="/api/search/parlement"
          mapSuggestions={suggestionGroups}
          placeholder="Nom, groupe, scrutin, loi"
          required
          inputClassName="min-h-11 w-full rounded-lg bg-transparent px-3 text-base text-neutral-900 placeholder:text-neutral-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        />
        <button
          type="submit"
          aria-label="Rechercher"
          title="Rechercher"
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg bg-primary px-3 font-bold text-primary-foreground hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:px-5"
        >
          <Search className="h-5 w-5 sm:hidden" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Rechercher</span>
        </button>
      </div>
    </form>
  );
}
