/** Categories a search result can belong to, as the palette and the /recherche page name them. */
export const SEARCH_LOG_CATEGORIES = [
  "shortcuts",
  "politicians",
  "parties",
  "affairs",
  "scrutins",
  "factchecks",
  "dossiers",
  "communes",
  "territoires",
] as const;

export type SearchLogCategory = (typeof SEARCH_LOG_CATEGORIES)[number];
