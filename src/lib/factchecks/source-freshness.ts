import { db } from "@/lib/db";
import { FACTCHECK_ALLOWED_SOURCES } from "@/config/labels";
import { FACTCHECK_FEEDS, FACTCHECK_SOURCE_SILENCE_DAYS } from "@/config/factcheck-feeds";
import { PENDING_VERDICT_WHERE } from "@/lib/factchecks/pending-verdict";

/**
 * "Last item received" per allowed newsroom.
 *
 * The allow-list says which newsrooms may be published, not which ones still arrive. A newsroom
 * that stops sending anything stays on the list without a sound: this is the indicator that
 * makes the silence visible, in the sync log, in the admin and on /statistiques/factchecks.
 *
 * The date is the publication date of the newsroom's most recent article held, not the day it
 * was imported: a search that brings back a 2020 article today says nothing about the flow.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SourceFreshness {
  source: string;
  /** Articles held for this newsroom in the scope of the query. */
  count: number;
  /** Publication date of the most recent one, ISO; null when none is held. */
  lastItemAt: string | null;
  /** Whole days since that date; null when none is held. */
  daysSilent: number | null;
  /** Nothing received for more than FACTCHECK_SOURCE_SILENCE_DAYS, or nothing at all. */
  silent: boolean;
}

export interface SourceFreshnessRow {
  source: string;
  count: number;
  lastItemAt: Date | null;
}

/**
 * One line per allowed newsroom, including those with nothing held, most recent first and the
 * empty ones last. Rows of a source off the allow-list are ignored.
 */
export function buildSourceFreshness(rows: SourceFreshnessRow[], now: Date): SourceFreshness[] {
  const bySource = new Map(rows.map((row) => [row.source, row]));
  return FACTCHECK_ALLOWED_SOURCES.map((source) => toLine(source, bySource.get(source), now)).sort(
    mostRecentFirst
  );
}

function toLine(source: string, row: SourceFreshnessRow | undefined, now: Date): SourceFreshness {
  const last = row?.lastItemAt ?? null;
  const count = row?.count ?? 0;
  if (last === null) {
    return { source, count, lastItemAt: null, daysSilent: null, silent: true };
  }
  const daysSilent = Math.max(0, Math.floor((now.getTime() - last.getTime()) / DAY_MS));
  return {
    source,
    count,
    lastItemAt: last.toISOString(),
    daysSilent,
    silent: daysSilent > FACTCHECK_SOURCE_SILENCE_DAYS,
  };
}

/** Latest item first, newsrooms with nothing held last, names breaking ties. */
function mostRecentFirst(a: SourceFreshness, b: SourceFreshness): number {
  if (a.lastItemAt === b.lastItemAt) return a.source.localeCompare(b.source, "fr");
  if (a.lastItemAt === null) return 1;
  if (b.lastItemAt === null) return -1;
  return b.lastItemAt.localeCompare(a.lastItemAt);
}

export interface PipelineSourceFreshness extends SourceFreshness {
  /** Drafts read from the newsroom's feed, waiting for its verdict to be copied in the admin. */
  pendingVerdicts: number;
  /** Whether a feed of FACTCHECK_FEEDS covers this newsroom, on top of the API. */
  hasFeed: boolean;
}

/**
 * The indicator over everything received, drafts included: what the sync log and the admin show.
 * The public page builds its own from published fact-checks only (factcheckStats).
 */
export async function getPipelineSourceFreshness(
  now: Date = new Date()
): Promise<PipelineSourceFreshness[]> {
  const where = { source: { in: [...FACTCHECK_ALLOWED_SOURCES] } };
  const [received, pending] = await Promise.all([
    db.factCheck.groupBy({
      by: ["source"],
      where,
      _count: true,
      _max: { publishedAt: true },
    }),
    db.factCheck.groupBy({
      by: ["source"],
      where: { ...where, ...PENDING_VERDICT_WHERE, publicationStatus: "DRAFT" },
      _count: true,
    }),
  ]);

  const pendingBySource = new Map(pending.map((row) => [row.source, row._count]));
  const feedSources = new Set(FACTCHECK_FEEDS.map((feed) => feed.source));

  return buildSourceFreshness(
    received.map((row) => ({
      source: row.source,
      count: row._count,
      lastItemAt: row._max.publishedAt,
    })),
    now
  ).map((line) => ({
    ...line,
    pendingVerdicts: pendingBySource.get(line.source) ?? 0,
    hasFeed: feedSources.has(line.source),
  }));
}
