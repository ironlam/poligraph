import type { Metadata } from "next";

const NOINDEX_FOLLOW = { index: false, follow: true } as const;

/**
 * A dossier commun page (/affaires/dossiers/[slug], #1479) exists only when it gathers at least
 * this many published fiches of public politicians. Below that it is a single fiche with a longer
 * title: the page returns 404 and the sitemap does not list it.
 */
export const AFFAIR_CASE_MIN_PUBLIC_FICHES = 2;

/**
 * The list of names repeats what each fiche already says. The page earns a place in the index
 * through the summary of the procedure, written by hand: below this length (after trim) it stays
 * noindex,follow. Threshold set on 2026-12-02, when the three summaries measured 593 to
 * 783 characters.
 */
export const AFFAIR_CASE_MIN_SUMMARY_LENGTH = 200;

export interface AffairCaseIndexSignals {
  /** Published fiches of public politicians attached to the case. */
  publicFicheCount: number;
  summary: string | null;
}

export function isPublicAffairCase(publicFicheCount: number): boolean {
  return publicFicheCount >= AFFAIR_CASE_MIN_PUBLIC_FICHES;
}

/**
 * Same rule for every case. Applied as is by the sitemap (src/app/sitemap.ts, affair case pages):
 * keep both on this function.
 */
export function isIndexableAffairCase({ publicFicheCount, summary }: AffairCaseIndexSignals) {
  return (
    isPublicAffairCase(publicFicheCount) &&
    (summary?.trim().length ?? 0) >= AFFAIR_CASE_MIN_SUMMARY_LENGTH
  );
}

/** `robots` fragment from a verdict computed once by the data layer. */
export function affairCaseRobotsMetadata(indexable: boolean): Pick<Metadata, "robots"> {
  return indexable ? {} : { robots: NOINDEX_FOLLOW };
}
