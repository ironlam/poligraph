import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import type { DossierStatus } from "@/generated/prisma";
import type { DossierTimelineEntry } from "@/types/legislation";
import type { BandScrutin } from "@/lib/votes/seance-band";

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
  cacheTag("votes", "dossiers");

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
 * Scrutins of one dossier in one sitting: the official sitting when known, else the same voting
 * day. Always called with the same three arguments so the cache holds one entry per sitting.
 * Bounded: the largest sitting holds about a hundred scrutins.
 */
export async function getSeanceScrutins(
  dossierId: string,
  officialSeanceRef: string | null,
  votingDay: string
): Promise<BandScrutin[]> {
  "use cache";
  cacheLife("synced");
  cacheTag("votes");

  return db.scrutin.findMany({
    where: officialSeanceRef
      ? { dossierLegislatifId: dossierId, officialSeanceRef }
      : { dossierLegislatifId: dossierId, votingDate: new Date(`${votingDay}T00:00:00Z`) },
    select: { id: true, slug: true, sequence: true, result: true, title: true },
    orderBy: { sequence: "asc" },
  });
}
