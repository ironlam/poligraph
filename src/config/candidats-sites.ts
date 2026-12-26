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
  // Read on 2026-12-03, each agenda page opened: the candidate's own meetings, dated.
  "antoine-mikolajczak": ["parti-equinoxe.fr"], // /nos-evenements
  "david-lisnard": ["unenouvelleenergie.fr"], // /agenda, the party publishes his meetings
  "delphine-batho": ["delphinebatho.fr"], // /agenda
  "fabien-roussel": ["fabienroussel2027.fr"], // /events
  "nathalie-arthaud": ["nathalie-arthaud.info"], // /presidentielle/agenda
  "raphael-glucksmann": ["glucks2027.fr"], // /meeting
  "selma-labib": ["npa-revolutionnaires.org"], // /rubriques/agenda
  // Read on 2026-12-03: an agenda of the candidate's meetings, none upcoming that day.
  "karim-bouamrane": ["lafrancehumaineetforte.fr"], // /agenda.html
  "marine-le-pen": ["marinelepen.com"], // /deplacements
  "olivier-becht": ["becht2027.fr"], // /tour-de-france/les-etapes-du-tour
  "teddy-riner": ["riner2027.fr"], // /agenda
  // Read on 2026-12-26: the site of her campaign financing association, an agenda of her own
  // appearances, none announced that day (a January meeting is announced without date or place).
  "natacha-polony": ["npolony.fr"], // /agenda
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
