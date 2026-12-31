import { matchesHost } from "@/lib/url-host";

/**
 * Credit of an official portrait, read from the host that serves it.
 *
 * The European Parliament allows reuse when the source is cited (legal notice of europarl.europa.eu).
 * The Assemblée nationale, the Sénat and the HATVP reserve their photographs: naming them is the
 * least a reuse owes them, while their written agreement is asked for separately.
 *
 * Keyed by host rather than by `photoSource`: the credit then always names who serves the file
 * shown, whatever writer stored it. NosDéputés republishes the Assemblée's portraits.
 */
const INSTITUTION_CREDITS: ReadonlyArray<{ host: string; credit: string }> = [
  { host: "assemblee-nationale.fr", credit: "© Assemblée nationale" },
  { host: "nosdeputes.fr", credit: "© Assemblée nationale" },
  { host: "senat.fr", credit: "© Sénat" },
  { host: "europarl.europa.eu", credit: "© Union européenne, source : Parlement européen" },
  { host: "hatvp.fr", credit: "source : HATVP" },
];

/** The credit line of an official portrait, or null when the photo is served by no institution. */
export function institutionCreditFor(photoUrl: string | null | undefined): string | null {
  if (!photoUrl) return null;
  return INSTITUTION_CREDITS.find(({ host }) => matchesHost(photoUrl, host))?.credit ?? null;
}
