export interface DossierTimelineEntry {
  code: string; // "DEBATS-SEANCE", "COM-FOND-RAPPORT"
  label: string; // nomCanonique from AN open data
  date: string | null; // ISO date string
  chamber: string; // "AN" | "SENAT" | "CMP" | "CC" | "GOV"
  voteRefs?: string[]; // Exact official links to AN scrutins, used as a trusted anchor.
  /** CC-CONCLUSION only: the Conseil constitutionnel's decision (statutConclusion). */
  conclusion?: { code: string; label: string };
  /** CC-CONCLUSION only: link to the decision (urlConclusion). */
  url?: string;
  /** CC-CONCLUSION only: "2025-889 DC" (anneeDecision, numDecision). */
  reference?: string;
  children?: DossierTimelineEntry[];
}
