import type { DossierTimelineEntry } from "@/types/legislation";

/**
 * Decision of the Conseil constitutionnel on a text, as the AN open data records it: the
 * `CC-CONCLUSION` act, whose `statutConclusion.fam_code` is one of the four TCD codes below
 * (checked on the 17th legislature's file, 21/12/2026), with the link to the decision.
 */

export interface ConstitutionalDecision {
  /** TCD01 to TCD04, or another code the AN may add. */
  code: string;
  /** The AN's own word: "Conforme", "Partiellement conforme"… */
  label: string;
  /** ISO date of the decision. */
  date: string | null;
  url: string | null;
  /** "2025-889 DC" when the AN gives the number. */
  reference: string | null;
}

export const CC_CONCLUSION_CODE = "CC-CONCLUSION";

/** The fields of an AN act this module reads. */
export interface ConclusionActe {
  codeActe: string;
  statutConclusion?: { fam_code?: string; libelle?: string | null } | null;
  urlConclusion?: string | null;
  numDecision?: string | null;
  anneeDecision?: string | null;
}

/** The decision fields of a CC-CONCLUSION act, kept in the dossier timeline for the pages. */
export function constitutionalConclusion(
  acte: ConclusionActe
): Pick<DossierTimelineEntry, "conclusion" | "url" | "reference"> {
  const code = acte.statutConclusion?.fam_code;
  const label = acte.statutConclusion?.libelle;
  if (acte.codeActe !== CC_CONCLUSION_CODE || !code || !label) return {};
  return {
    conclusion: { code, label },
    ...(acte.urlConclusion ? { url: acte.urlConclusion } : {}),
    ...(acte.numDecision && acte.anneeDecision
      ? { reference: `${acte.anneeDecision}-${acte.numDecision} DC` }
      : {}),
  };
}

const OUTCOME: Readonly<Record<string, string>> = {
  TCD01: "conforme à la Constitution",
  TCD02: "partiellement conforme à la Constitution : des dispositions sont censurées",
  TCD03: "conforme à la Constitution, avec des réserves d'interprétation",
  TCD04: "non conforme à la Constitution",
};

/** What the Conseil decided, as the end of "le Conseil constitutionnel a jugé le texte …". */
export function decisionOutcome(decision: ConstitutionalDecision): string {
  return OUTCOME[decision.code] ?? decision.label.toLowerCase();
}

/** The AN links decisions over http; the Conseil serves the same path over https. */
export function decisionUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.replace(/^http:\/\//, "https://");
}

/**
 * Reads the conclusion entry of a dossier timeline (see `DossierTimelineEntry`), or null when
 * the value is not one: the timeline is stored as JSON, its shape is checked here.
 */
export function toConstitutionalDecision(value: unknown): ConstitutionalDecision | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Record<string, unknown>;
  if (entry.code !== CC_CONCLUSION_CODE) return null;
  const conclusion = entry.conclusion as Record<string, unknown> | undefined;
  if (!conclusion || typeof conclusion.code !== "string" || typeof conclusion.label !== "string") {
    return null;
  }
  return {
    code: conclusion.code,
    label: conclusion.label,
    date: typeof entry.date === "string" ? entry.date : null,
    url: decisionUrl(typeof entry.url === "string" ? entry.url : null),
    reference: typeof entry.reference === "string" ? entry.reference : null,
  };
}
