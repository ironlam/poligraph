/** Orders are presentation variants of the same indexable conviction list. */
export const CONDAMNATION_SORTS = ["recent", "date", "severity", "nom"] as const;
export type CondamnationSort = (typeof CONDAMNATION_SORTS)[number];
export const DEFAULT_CONDAMNATION_SORT: CondamnationSort = "recent";

export const CONDAMNATION_SORT_OPTIONS = [
  { key: "recent", label: "Récentes et graves" },
  { key: "date", label: "Dernières condamnations" },
  { key: "severity", label: "Gravité" },
  { key: "nom", label: "Nom" },
];

export interface CondamnationListParams {
  mandat?: string;
  certainty: string;
  parti?: string;
  view: string;
  sort?: CondamnationSort;
  page?: number;
}

export function buildCondamnationListHref(current: CondamnationListParams): string {
  const params = new URLSearchParams();
  if (current.mandat) params.set("mandat", current.mandat);
  if (current.view === "stats") {
    params.set("view", "stats");
  } else {
    if (current.certainty !== "tous") params.set("certainty", current.certainty);
    if (current.parti) params.set("parti", current.parti);
    if (current.sort && current.sort !== DEFAULT_CONDAMNATION_SORT)
      params.set("sort", current.sort);
    if (current.page && current.page > 1) params.set("page", String(current.page));
  }
  const query = params.toString();
  return `/affaires/condamnations${query ? `?${query}` : ""}`;
}
