import { SCRUTINS_AGREGES } from "@/config/elections-agregees";

/**
 * Beyond this many candidacies the national page shows no list: a list cut at 500 made the page
 * announce "500 candidats" for 7 893 departmental pairs (measured in production, 2026-11-29).
 */
export const CANDIDACIES_LIST_MAX = 500;

export interface VueCandidatures {
  /** Results imported by commune from the aggregated dataset (Territoires v2, lot D): elected
   * members not imported, `partyLabel` holding the nuance given by the ministry, not a party. */
  resultatsAgreges: boolean;
  /** False: only the true total is shown. */
  liste: boolean;
}

/** Pure: what the national page of an election may say about its candidacies. */
export function vueCandidatures(slug: string, total: number): VueCandidatures {
  return {
    resultatsAgreges: (SCRUTINS_AGREGES as readonly string[]).includes(slug),
    liste: total <= CANDIDACIES_LIST_MAX,
  };
}
