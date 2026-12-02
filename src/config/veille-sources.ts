import { isVerifiedAffairPressUrl } from "@/config/affair-sources";

/**
 * Closed register of the hosts a draft of the territorial watch (Territoires v2, D27) may cite
 * as its source. Checked by the write route before anything is stored; the route never fetches
 * the address.
 *
 * Two shelves. Common hosts are valid for every territory: the audit chambers and the press
 * already admitted for judicial facts (`affair-sources.ts`, one list for both uses). The
 * official site of a collectivity and its prefecture are valid for that territory alone, so a
 * page of one department cannot source an event of another. An entry is added only after its
 * address was opened and read, never from memory or by analogy with a neighbour.
 */

const HOTES_COMMUNS: readonly string[] = ["ccomptes.fr"];

/**
 * Key `DEP:<code>` or `REG:<code>`. The ten collectivities of the pilot (lot E, step 4): four
 * regions and six departments, of varied sizes, two of them overseas. Each address is the one
 * the State's directory of administrations (lannuaire.service-public.gouv.fr) gives for the
 * council, read on 2026-11-30. Collectivities with a particular status are left out: the event
 * sentences name a "conseil départemental" or a "conseil régional".
 */
export const VEILLE_HOTES_TERRITOIRE: Readonly<Record<string, readonly string[]>> = {
  "REG:04": ["regionreunion.com"],
  "REG:11": ["iledefrance.fr"],
  // The open-data portal of the region is on a domain of its own (no hyphen).
  "REG:24": ["centre-valdeloire.fr", "data.centrevaldeloire.fr"],
  "REG:53": ["bretagne.bzh"],
  "DEP:29": ["finistere.fr"],
  "DEP:48": ["lozere.fr"],
  "DEP:55": ["meuse.fr"],
  "DEP:59": ["lenord.fr"],
  "DEP:93": ["seinesaintdenis.fr"],
  "DEP:971": ["cg971.fr"],
};

const matches = (hostname: string, allowed: string) =>
  hostname === allowed || hostname.endsWith(`.${allowed}`);

/** Host of a plain https address (no port, no credentials), without its `www.`. Null otherwise. */
export function hoteHttps(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
  return url.hostname.toLowerCase().replace(/^www\./, "");
}

/** True when the address is a plain https page of a host admitted for this territory. */
export function isVeilleSourceUrl(
  rawUrl: string,
  territoryType: "DEP" | "REG",
  territoryCode: string,
  hotesTerritoire: Readonly<Record<string, readonly string[]>> = VEILLE_HOTES_TERRITOIRE
): boolean {
  const hostname = hoteHttps(rawUrl);
  if (!hostname) return false;
  const duTerritoire = hotesTerritoire[`${territoryType}:${territoryCode}`] ?? [];
  return (
    [...HOTES_COMMUNS, ...duTerritoire].some((allowed) => matches(hostname, allowed)) ||
    isVerifiedAffairPressUrl(rawUrl)
  );
}
