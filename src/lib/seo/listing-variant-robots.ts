import { PRESIDENTIAL_CANDIDATES_FILTER_KEYS } from "./listing-filters";

/**
 * `X-Robots-Tag: noindex, follow` on the filtered variants of a listing that is statically
 * rendered, so cannot read its query string to decide its robots metadata.
 *
 * Why a header: a page that reads `searchParams` is rendered on every request, whatever its
 * `revalidate` (#1572). The presidential candidates directory now renders once and applies its
 * filters in the browser, so its HTML is the same for `?q=dupont` as for the bare address. The
 * header, applied at the edge before any cache, keeps every variant out of the index as the
 * metadata did; the canonical in the shared HTML still names the bare listing.
 *
 * Any value matches, empty included: an empty filter is not linked anywhere, and noindex is the
 * safe side.
 */

// Structural subset of Next's custom-route Header type, with its query matcher.
type NextHeaderRule = {
  source: string;
  has: Array<{ type: "query"; key: string }>;
  headers: Array<{ key: string; value: string }>;
};

export const PRESIDENTIAL_CANDIDATES_PATH = "/elections/presidentielle-2027/candidats";
export const PROGRAMMES_PATH = "/programmes";

const STATIC_LISTINGS: ReadonlyArray<{ source: string; keys: readonly string[] }> = [
  { source: PRESIDENTIAL_CANDIDATES_PATH, keys: PRESIDENTIAL_CANDIDATES_FILTER_KEYS },
  // The presidential directory used to be embedded in /programmes: its filters may still reach
  // that address from old links, and the page no longer reads its query string.
  { source: PROGRAMMES_PATH, keys: PRESIDENTIAL_CANDIDATES_FILTER_KEYS },
];

export const LISTING_VARIANT_NOINDEX_HEADERS: NextHeaderRule[] = STATIC_LISTINGS.flatMap(
  ({ source, keys }) =>
    keys.map((key) => ({
      source,
      has: [{ type: "query" as const, key }],
      headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
    }))
);
