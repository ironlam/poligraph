import { SCRUTINS_AGREGES } from "@/config/elections-agregees";
import type { ElectionStatus } from "@/types";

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

/**
 * Pure: what the national page says when the base holds no national result for a round. "After
 * the ballot" is only true while the ballot is under way: a completed one (the lot D ballots,
 * imported by commune only) says the national figures are not shown here, and never invents one.
 */
export function sansResultatsNationaux(
  status: ElectionStatus,
  resultatsAgreges: boolean
): { texte: string; versCommunes: boolean } {
  if (status !== "COMPLETED") {
    return { texte: "Les résultats seront disponibles après le scrutin.", versCommunes: false };
  }
  return {
    texte: resultatsAgreges
      ? "Les résultats nationaux de ce scrutin ne sont pas repris sur cette page. Les résultats de chaque commune figurent sur sa page."
      : "Les résultats nationaux de ce scrutin ne sont pas repris sur cette page.",
    versCommunes: resultatsAgreges,
  };
}

/** Pure: what the national page of an election may say about its candidacies. */
export function vueCandidatures(slug: string, total: number): VueCandidatures {
  return {
    resultatsAgreges: (SCRUTINS_AGREGES as readonly string[]).includes(slug),
    liste: total <= CANDIDACIES_LIST_MAX,
  };
}
