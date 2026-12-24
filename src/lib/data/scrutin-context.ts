import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import type { AmendmentStatus, Chamber, DossierStatus } from "@/generated/prisma";
import type { DossierTimelineEntry } from "@/types/legislation";
import type { BandScrutin } from "@/lib/votes/seance-band";
import { SCRUTIN_PAGE_DATA_TAG } from "@/lib/cache-tags";

/**
 * Reads of the scrutin page that situate the vote: the dossier it belongs to, and the other
 * scrutins of that dossier in the same sitting. The dossier is read through the
 * `dossierLegislatifId` relation only, never through a JSON field.
 */

export interface ScrutinDossierProgress {
  id: string;
  externalId: string;
  slug: string | null;
  title: string;
  shortTitle: string | null;
  number: string | null;
  status: DossierStatus;
  filingDate: Date | null;
  timeline: DossierTimelineEntry[] | null;
  authors: { fullName: string; slug: string }[];
}

/** One row by primary key; the timeline is a single JSON column of the dossier. */
export async function getScrutinDossierProgress(
  dossierId: string
): Promise<ScrutinDossierProgress | null> {
  "use cache";
  cacheLife("synced");
  // "politicians": the author names are those of published profiles, and an edit or an
  // unpublication purges that tag, not "votes" or "dossiers".
  cacheTag("votes", "dossiers", "politicians", SCRUTIN_PAGE_DATA_TAG);

  const d = await db.legislativeDossier.findUnique({
    where: { id: dossierId },
    select: {
      id: true,
      externalId: true,
      slug: true,
      title: true,
      shortTitle: true,
      number: true,
      status: true,
      filingDate: true,
      timeline: true,
      authors: {
        where: { role: "AUTEUR", politician: { publicationStatus: "PUBLISHED" } },
        select: { politician: { select: { fullName: true, slug: true } } },
        orderBy: { politician: { lastName: "asc" } },
      },
    },
  });
  if (!d) return null;
  return {
    ...d,
    timeline: Array.isArray(d.timeline) ? (d.timeline as unknown as DossierTimelineEntry[]) : null,
    authors: d.authors.map((a) => a.politician),
  };
}

/**
 * Scrutins of one dossier in one sitting of one chamber: the official sitting when known, else the
 * same voting day. The chamber matters on the fallback: the Sénat import sets no sitting reference,
 * and both chambers can vote on one dossier the same day, with independent numbering. Always
 * called with the same four arguments so the cache holds one entry per sitting.
 * Bounded: the largest sitting holds about a hundred scrutins.
 */
export async function getSeanceScrutins(
  dossierId: string,
  chamber: Chamber,
  officialSeanceRef: string | null,
  votingDay: string
): Promise<BandScrutin[]> {
  "use cache";
  cacheLife("synced");
  cacheTag("votes", SCRUTIN_PAGE_DATA_TAG);

  return db.scrutin.findMany({
    where: officialSeanceRef
      ? { dossierLegislatifId: dossierId, chamber, officialSeanceRef }
      : {
          dossierLegislatifId: dossierId,
          chamber,
          votingDate: new Date(`${votingDay}T00:00:00Z`),
        },
    select: { id: true, slug: true, sequence: true, result: true, title: true },
    orderBy: { sequence: "asc" },
  });
}

export interface ScrutinPrincipalAmendment {
  externalId: string;
  number: string;
  authorType: string | null;
  authorName: string | null;
  article: string | null;
  content: string | null;
  summary: string | null;
  status: AmendmentStatus;
  texteRef: string | null;
  legislature: number;
}

/**
 * The amendment a scrutin was about, through `ScrutinAmendment` with the PRINCIPAL role. Five
 * scrutins carry two PRINCIPAL links (V409 rect. and V408 for one title naming n° 408): the most
 * confident link wins, then the first by uid, so the choice is stable.
 */
export async function getScrutinPrincipalAmendment(
  scrutinId: string
): Promise<ScrutinPrincipalAmendment | null> {
  "use cache";
  cacheLife("synced");
  cacheTag("votes", "dossiers", SCRUTIN_PAGE_DATA_TAG);

  const link = await db.scrutinAmendment.findFirst({
    where: { scrutinId, role: "PRINCIPAL" },
    orderBy: [
      { parserConfidence: { sort: "desc", nulls: "last" } },
      { amendment: { externalId: "asc" } },
    ],
    select: {
      amendment: {
        select: {
          externalId: true,
          number: true,
          authorType: true,
          authorName: true,
          article: true,
          content: true,
          summary: true,
          status: true,
          texteRef: true,
          legislature: true,
        },
      },
    },
  });
  return link?.amendment ?? null;
}

/**
 * Amendments filed on the same article of the same text, counted by recorded fate. Scoped by
 * `texteRef` (one reading of one text), not by dossier, so commission and séance texts stay apart.
 */
export async function getArticleAmendmentStats(
  texteRef: string,
  article: string
): Promise<{ status: AmendmentStatus; count: number }[]> {
  "use cache";
  cacheLife("synced");
  cacheTag("votes", "dossiers", SCRUTIN_PAGE_DATA_TAG);

  const rows = await db.amendment.groupBy({
    by: ["status"],
    where: { texteRef, article },
    _count: { _all: true },
  });
  return rows.map((r) => ({ status: r.status, count: r._count._all }));
}
