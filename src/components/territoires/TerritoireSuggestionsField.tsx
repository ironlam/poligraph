"use client";

import {
  SearchSuggestionsInput,
  type SearchSuggestionGroup,
} from "@/components/search/SearchSuggestionsInput";

export interface TerritoireSuggestionsResponse {
  communes: {
    code: string;
    name: string;
    postalCodes: string[];
    departmentCode: string;
    departmentName: string | null;
    href: string;
  }[];
  departements: { code: string; name: string | null; regionName: string | null; href: string }[];
  regions: { code: string; name: string; href: string }[];
}

/** "codes postaux 75001, 75002 et 18 autres": every code up to three, then a count. */
function postalCodesLabel(codes: string[]): string | null {
  if (codes.length === 0) return null;
  if (codes.length === 1) return `code postal ${codes[0]}`;
  const shown =
    codes.length <= 3
      ? codes.join(", ")
      : `${codes.slice(0, 2).join(", ")} et ${codes.length - 2} autres`;
  return `codes postaux ${shown}`;
}

/**
 * Homonyms ("Saint-Martin", "Sainte-Marie") are told apart by their department, then their codes,
 * as read from the commune row: nothing is added that the base does not hold.
 */
export function mapTerritoireSuggestions(
  data: TerritoireSuggestionsResponse
): SearchSuggestionGroup[] {
  return [
    {
      label: "Communes",
      options: data.communes.map((c) => ({
        href: c.href,
        label: c.name,
        detail: [
          c.departmentName ? `${c.departmentName} (${c.departmentCode})` : c.departmentCode,
          postalCodesLabel(c.postalCodes),
          `code INSEE ${c.code}`,
        ]
          .filter(Boolean)
          .join(" · "),
      })),
    },
    {
      label: "Départements",
      options: data.departements.map((d) => ({
        href: d.href,
        label: d.name ?? d.code,
        detail: [`Département ${d.code}`, d.regionName].filter(Boolean).join(" · "),
      })),
    },
    {
      label: "Régions",
      options: data.regions.map((r) => ({
        href: r.href,
        label: r.name,
        detail: `Région, code ${r.code}`,
      })),
    },
  ].filter((g) => g.options.length > 0);
}

/** The text field of `TerritoireSearch`: suggestions while typing, the GET form underneath. */
export function TerritoireSuggestionsField({
  id,
  defaultValue,
  describedBy,
  inputClassName,
}: {
  id: string;
  defaultValue: string;
  describedBy: string;
  inputClassName: string;
}) {
  return (
    <SearchSuggestionsInput
      key={defaultValue}
      id={id}
      name="q"
      required
      describedBy={describedBy}
      defaultValue={defaultValue}
      endpoint="/api/search/territoires"
      mapSuggestions={mapTerritoireSuggestions}
      placeholder="Commune, département, région ou code postal"
      inputClassName={inputClassName}
    />
  );
}
