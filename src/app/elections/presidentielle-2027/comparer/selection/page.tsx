import type { Metadata } from "next";
import { PRESIDENTIAL_COMPARISON_PATH } from "@/lib/presidentielle/comparison-rewrite";
import { metadata as comparisonMetadata } from "../page";
import { PresidentialComparison, type SearchParams } from "../comparison-page";

/**
 * Internal target of `/elections/presidentielle-2027/comparer?candidat=…&theme=…` (rewritten by
 * src/proxy.ts, see comparison-rewrite.ts). Rendered per request on purpose: the combinations of
 * candidates, subjects and pages are unbounded and kept out of the index, so an ISR entry for each
 * would cost writes for pages read once. The data readers below are cached.
 */
// Same metadata as the bare page: noindex,follow, canonical to the bare comparison.
export const metadata: Metadata = {
  ...comparisonMetadata,
  alternates: { canonical: PRESIDENTIAL_COMPARISON_PATH },
};

export default async function PresidentialComparisonSelectionPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return PresidentialComparison({ rawParams: await searchParams });
}
