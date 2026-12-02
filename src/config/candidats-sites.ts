import { hoteHttps } from "@/config/veille-sources";

/**
 * Closed register of the official campaign sites a public meeting of a candidate (Territoires v2,
 * D30) may cite as its announcement. Key: the slug of the candidate's fiche. A site is a source
 * for its own candidate only, and a party site is listed only where the candidate's own meetings
 * are published on it. An entry is added after its agenda page was opened and read, never from
 * memory.
 */
export const CANDIDATS_SITES: Readonly<Record<string, readonly string[]>> = {
  // Read on 2026-12-02: /actualites, /agenda-de-campagne and /evenement carry dated meetings.
  "edouard-philippe": ["edouardphilippe.fr"],
  "jean-luc-melenchon": ["melenchon2027.fr"],
  "nicolas-dupont-aignan": ["debout-la-france.fr"],
};

/** True when the address is a plain https page of a site admitted for this candidate. */
export function isCandidatSiteUrl(
  rawUrl: string,
  politicianSlug: string,
  registre: Readonly<Record<string, readonly string[]>> = CANDIDATS_SITES
): boolean {
  const hote = hoteHttps(rawUrl);
  if (!hote || !Object.hasOwn(registre, politicianSlug)) return false;
  return registre[politicianSlug]!.some((admis) => hote === admis || hote.endsWith(`.${admis}`));
}
