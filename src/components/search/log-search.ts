import { SEARCH_LOG_CATEGORIES, type SearchLogCategory } from "@/config/search-log";
import type { SearchLogInput } from "@/lib/security/schemas/search-log";

const ENDPOINT = "/api/journal-recherche";

/**
 * Sends one finished search to the log, without delaying navigation: `sendBeacon` survives the
 * page change a result click triggers, `fetch` with keepalive covers browsers without it.
 */
export function logSearch(entry: SearchLogInput): void {
  if (entry.query.trim().length < 2) return;
  const body = JSON.stringify(entry);
  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const sent = navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "application/json" }));
      if (sent) return;
    }
    void fetch(ENDPOINT, {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json" },
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Logging never breaks a search.
  }
}

function isLogCategory(key: string): key is SearchLogCategory {
  return (SEARCH_LOG_CATEGORIES as readonly string[]).includes(key);
}

/**
 * Category and 1-based rank of the clicked result, counted across the categories as displayed.
 * Empty when the href is not among them, so a stale click never sends an invalid entry.
 */
export function clickedResult(
  categories: ReadonlyArray<{ key: string; results: ReadonlyArray<{ href: string }> }>,
  href: string
): Pick<SearchLogInput, "clickedCategory" | "clickedPosition"> {
  let position = 0;
  for (const category of categories) {
    for (const result of category.results) {
      position += 1;
      if (result.href === href && isLogCategory(category.key)) {
        return { clickedCategory: category.key, clickedPosition: position };
      }
    }
  }
  return {};
}
