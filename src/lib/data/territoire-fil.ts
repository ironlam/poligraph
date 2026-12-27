import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { isMissingTableError } from "@/lib/data/commune-population";
import type { RepereTerritoryKind } from "@/config/territoire-reperes";
import { ficheCandidatPath } from "@/lib/territoires/rendez-vous-liens";
import {
  isEvenementSourceUrl,
  parseEvenementPayload,
  type TerritoireEvenementPayload,
} from "@/lib/territoires/evenements";

/**
 * Reader of the "fil du territoire" (Territoires v2, lot B): the latest published events of one
 * territory. One territory per call, so nothing here can compare two of them.
 */

export interface FilEvenement {
  id: string;
  /** ISO date (yyyy-mm-dd) of the fact. */
  date: string;
  evenement: TerritoireEvenementPayload;
  source: { label: string; url: string };
  /** Page of the site that says more: the fiche of the candidate, for one of their meetings. */
  lien?: { label: string; href: string };
}

/** The block shows three lines at most. */
export const FIL_LIMIT = 3;
/** Rows read to fill them: a row whose payload no longer matches its schema is skipped. */
const FIL_READ = FIL_LIMIT * 2;

/** Same tags as the page readers of `territoires.ts`: a region is `territoire:region-<code>`. */
function territoireTag(type: RepereTerritoryKind, code: string): string {
  return type === "REG" ? `territoire:region-${code}` : `territoire:${code}`;
}

/**
 * A meeting is published before it takes place, and the news of a territory only hold what has
 * happened. That flips on the clock, so the clock is read outside the cached rows (AGENTS.md,
 * caching strategy) and a date to come is dropped here, on every call. A meeting stays « à venir »
 * until its day is over (`commune-rendez-vous.ts`): it enters the fil the day after, so that a
 * commune page never shows it twice.
 */
const dejaEuLieu = (rows: FilEvenement[], aujourdhui = new Date().toISOString().slice(0, 10)) =>
  rows.filter((row) =>
    row.evenement.type === "RENDEZ_VOUS_CANDIDAT" ? row.date < aujourdhui : row.date <= aujourdhui
  );
/** Rows to come a territory may hold at once before they could crowd out its three lines. */
const FIL_A_VENIR = 10;

/** Published events of one territory, most recent first. Empty while nothing is published. */
export async function getFilTerritoire(
  type: RepereTerritoryKind,
  code: string
): Promise<FilEvenement[]> {
  return dejaEuLieu(await loadFil(type, code)).slice(0, FIL_LIMIT);
}

async function loadFil(type: RepereTerritoryKind, code: string): Promise<FilEvenement[]> {
  "use cache";
  cacheLife("synced");
  cacheTag("territoires", territoireTag(type, code));

  let rows;
  try {
    rows = await db.territoireEvenement.findMany({
      where: { territoryType: type, territoryCode: code, status: "PUBLISHED" },
      orderBy: [{ occurredOn: "desc" }, { createdAt: "desc" }],
      take: FIL_READ + FIL_A_VENIR,
      select: SELECT_FIL,
    });
  } catch (error) {
    // The code can ship before prisma/migrations/manual/2026-11-15-territoire-evenements.sql.
    if (isMissingTableError(error)) return [];
    throw error;
  }

  return lignes(rows);
}

/** Entries of the RSS feed of one territory. */
export const FLUX_LIMIT = 50;

/**
 * Published events of one territory for its RSS feed, most recent first. Same rows, same filter
 * and same tags as the fil, only more of them: whatever invalidates the block refreshes the feed.
 */
export async function getFluxTerritoire(
  type: RepereTerritoryKind,
  code: string
): Promise<FilEvenement[]> {
  return dejaEuLieu(await loadFlux(type, code));
}

async function loadFlux(type: RepereTerritoryKind, code: string): Promise<FilEvenement[]> {
  "use cache";
  cacheLife("synced");
  cacheTag("territoires", territoireTag(type, code));

  try {
    const rows = await db.territoireEvenement.findMany({
      where: { territoryType: type, territoryCode: code, status: "PUBLISHED" },
      orderBy: [{ occurredOn: "desc" }, { createdAt: "desc" }],
      take: FLUX_LIMIT,
      select: SELECT_FIL,
    });
    return lignes(rows);
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

/** The audit chamber reports listed under the accounts block: the most recent ones, bounded. */
export const RAPPORTS_CRC_LIMIT = 20;

/**
 * Published report notices of one territory, most recent first. Same cache profile and tags as
 * the fil: a publication in the admin shows within the 24 h of `synced`, like every event.
 */
export async function getRapportsCrcTerritoire(
  type: RepereTerritoryKind,
  code: string
): Promise<FilEvenement[]> {
  "use cache";
  cacheLife("synced");
  cacheTag("territoires", territoireTag(type, code));

  try {
    const rows = await db.territoireEvenement.findMany({
      where: { type: "RAPPORT_CRC", territoryType: type, territoryCode: code, status: "PUBLISHED" },
      orderBy: [{ occurredOn: "desc" }, { createdAt: "desc" }],
      take: RAPPORTS_CRC_LIMIT,
      select: SELECT,
    });
    return lignes(rows);
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

const SELECT = {
  id: true,
  type: true,
  occurredOn: true,
  payload: true,
  sourceLabel: true,
  sourceUrl: true,
} as const;

/** The fil also reads whose meeting a row is, to link back to the fiche of the candidate. */
const SELECT_FIL = {
  ...SELECT,
  candidacy: { select: { politician: { select: { slug: true, fullName: true } } } },
} as const;

/** Rows whose payload still matches its schema and whose source is a plain https link. */
function lignes(
  rows: Array<{
    id: string;
    type: string;
    occurredOn: Date;
    payload: unknown;
    sourceLabel: string;
    sourceUrl: string;
    candidacy?: { politician: { slug: string; fullName: string } | null } | null;
  }>
): FilEvenement[] {
  return rows.flatMap((row) => {
    const evenement = parseEvenementPayload(row.type, row.payload);
    if (!evenement || !isEvenementSourceUrl(row.sourceUrl)) return [];
    const candidat = row.candidacy?.politician;
    return [
      {
        id: row.id,
        date: row.occurredOn.toISOString().slice(0, 10),
        evenement,
        source: { label: row.sourceLabel, url: row.sourceUrl },
        ...(candidat && {
          lien: {
            label: `Fiche présidentielle 2027 : ${candidat.fullName}`,
            href: ficheCandidatPath(candidat.slug),
          },
        }),
      },
    ];
  });
}
