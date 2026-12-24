/**
 * Address of the presidential comparison and the internal route of its selections (#1572).
 *
 * The bare `/comparer` (the empty form, reached from the hub tabs) is statically rendered. A URL
 * that selects candidates, a theme, a subject or a page is rewritten by `src/proxy.ts` to the
 * internal `/comparer/selection`, which reads the query and is rendered per request: the
 * combinations are unbounded and noindex, so caching each one would only add ISR writes. The
 * rewrite is internal: the address bar and the canonical keep the public form.
 */

export const PRESIDENTIAL_COMPARISON_PATH = "/elections/presidentielle-2027/comparer";
export const PRESIDENTIAL_COMPARISON_SELECTION_PATH = `${PRESIDENTIAL_COMPARISON_PATH}/selection`;

const SELECTION_KEYS: readonly string[] = ["candidat", "theme", "sujet"];

/** True when the query selects something the comparison reads (`page-<slug>` included). */
function selectsComparison(searchParams: URLSearchParams): boolean {
  for (const key of searchParams.keys()) {
    if (SELECTION_KEYS.includes(key) || key.startsWith("page-")) return true;
  }
  return false;
}

/** Internal path for a comparison URL that selects something, or null for the bare page. */
export function presidentialComparisonRewritePath(
  pathname: string,
  searchParams: URLSearchParams
): string | null {
  if (pathname !== PRESIDENTIAL_COMPARISON_PATH) return null;
  return selectsComparison(searchParams) ? PRESIDENTIAL_COMPARISON_SELECTION_PATH : null;
}
