import { getDepartmentName } from "@/config/departments";

/**
 * What the readers and the write side of the candidates' meetings share: the election, the cache
 * tag of one candidacy, the address of a fiche. Pure, so a reader does not load the write side.
 */

export const RENDEZ_VOUS_ELECTION = "presidentielle-2027";

export const rendezVousTag = (candidacyId: string) => `rendez-vous:${candidacyId}`;

export const ficheCandidatPath = (politicianSlug: string) =>
  `/elections/${RENDEZ_VOUS_ELECTION}/candidats/${politicianSlug}`;

/** "76351" -> "76", "97120" -> "971". */
export const codeDepartementDeLaCommune = (inseeCode: string) =>
  inseeCode.slice(0, /^9[78]/.test(inseeCode) ? 3 : 2);

/** Cache tag of the meetings carried by the RSS feed of one department, and by nothing else. */
export const fluxRendezVousTag = (departementCode: string) => `flux-rendez-vous:${departementCode}`;

/** "76351" -> "Seine-Maritime". The department is read off the INSEE code, never typed. */
export function departementDeLaCommune(inseeCode: string): string | null {
  return getDepartmentName(codeDepartementDeLaCommune(inseeCode));
}
