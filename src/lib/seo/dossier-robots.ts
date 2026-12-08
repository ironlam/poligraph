import type { Metadata } from "next";

const NOINDEX_FOLLOW = { index: false, follow: true } as const;

/**
 * A dossier whose procedure reached a second reading stage (Assemblée then Sénat, top-level
 * timeline entries AN1 and SN1) has a page that tells something beyond its filing.
 * Measured on production on 2026-12-08: 1,874 of 2,503 dossiers have a single stage (the
 * filing), 29 have two and nothing else, none has more without also carrying a vote.
 */
export const DOSSIER_MIN_PROCEDURE_STAGES = 2;

/**
 * The indexability signals of a /parlement/dossiers/[slug] page, as counts of what the page
 * shows. Primitive on purpose: the page passes what it already read, the sitemap computes the
 * same counts in batch, and the rule stays testable without a database.
 */
export interface DossierIndexSignals {
  /** Scrutins attached to the dossier: the "Votes liés" block. */
  scrutinCount: number;
  /** Amendments filed on the dossier: the amendment block. */
  amendmentCount: number;
  /** `LegislativeDossier.adoptionDate` is set. */
  adopted: boolean;
  /** Published 2027 programme measures linked to the dossier, as `getDossierProgrammes` lists them. */
  publicMeasureCount: number;
  /** Top-level entries of `LegislativeDossier.timeline`, see `countProcedureStages`. */
  procedureStages: number;
}

/** Top-level timeline entries (one per reading stage). Anything but an array counts zero. */
export function countProcedureStages(timeline: unknown): number {
  return Array.isArray(timeline) ? timeline.length : 0;
}

/**
 * True when a dossier page carries content of its own, not only its filing.
 *
 * A dossier filed and never examined renders its official title, a summary generated from the
 * filed text, its authors, one timeline step and a link to the Assemblée. That is generated text
 * at scale from an external source, close to a duplicate of the Assemblée's own page: 1,875 such
 * pages entered the sitemap at once on 2026-12-07 when its cap was lifted. The summary is not a
 * signal, its generator covers the whole corpus (same lesson as `isIndexableScrutin`).
 *
 * A dossier keeps its page on any block of data Poligraph builds for it: a vote, an amendment,
 * an adoption, a link from a published programme measure, or a procedure that went past its first
 * stage. The rule reads events, never the authors or their group, so it treats every dossier
 * alike, and a page turns indexable by itself once a vote or an adoption arrives.
 *
 * noindex,follow: the withheld pages still pass link equity to their authors.
 */
export function isIndexableDossier(signals: DossierIndexSignals): boolean {
  return (
    signals.scrutinCount > 0 ||
    signals.amendmentCount > 0 ||
    signals.adopted ||
    signals.publicMeasureCount > 0 ||
    signals.procedureStages >= DOSSIER_MIN_PROCEDURE_STAGES
  );
}

/**
 * `robots` metadata fragment for a dossier page. Returns {} for an indexable dossier so it
 * inherits the site default. Spread into generateMetadata.
 */
export function dossierRobotsMetadata(signals: DossierIndexSignals): Pick<Metadata, "robots"> {
  return isIndexableDossier(signals) ? {} : { robots: NOINDEX_FOLLOW };
}
