import type { HubCandidacy } from "@/lib/data/hub";
import { CandidacyFieldBrowser } from "./CandidacyFieldBrowser";

/**
 * The whole field, not the published fiches: every sourced candidacy, pressenti/envisagé included.
 *
 * No `<Suspense>` around the browser: it reads the address in an effect, not with
 * `useSearchParams`, so the served HTML carries the whole list on a statically rendered page.
 */
export function HubCandidacyField({ candidacies }: { candidacies: HubCandidacy[] }) {
  return (
    <div>
      <CandidacyFieldBrowser candidacies={candidacies} />
    </div>
  );
}
