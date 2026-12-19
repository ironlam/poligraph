/**
 * Order of the queue of fact-checks waiting for a newsroom's verdict (/admin/factchecks/verdicts).
 *
 * The queue used to list the most recent article first, so the drafts about one person were
 * spread over its pages: on 2026-12-19, 15 of the 50 drafts named the same person, whose public
 * page showed 4 fact-checks. The drafts are now grouped by where the backlog is: an article comes
 * before another when a person it names has more articles waiting, then when it is older.
 *
 * The rule reads two things only, a count of waiting articles and a date. It knows no name, no
 * party and no audience figure, so it is the same for every person: `verdict-queue.test.ts` checks
 * that swapping the people leaves the order unchanged.
 */

export interface VerdictQueueEntry {
  id: string;
  publishedAt: Date;
  /** Politicians the draft is linked to, whatever their role in it. */
  politicianIds: string[];
}

/** Articles waiting for a verdict, per politician they name. */
export function pendingByPolitician(entries: VerdictQueueEntry[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    for (const id of new Set(entry.politicianIds)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Largest backlog first (the highest count among the people the article names, 0 when it names
 * nobody), then oldest article first, then id so that two pages never show the same row.
 * `counts` is taken over the whole queue, also when `entries` is a filtered part of it.
 */
export function orderVerdictQueue<T extends VerdictQueueEntry>(
  entries: T[],
  counts: ReadonlyMap<string, number> = pendingByPolitician(entries)
): T[] {
  const backlog = (entry: T) =>
    entry.politicianIds.reduce((max, id) => Math.max(max, counts.get(id) ?? 0), 0);
  return [...entries].sort(
    (a, b) =>
      backlog(b) - backlog(a) ||
      a.publishedAt.getTime() - b.publishedAt.getTime() ||
      a.id.localeCompare(b.id)
  );
}
