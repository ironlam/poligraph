import { revalidateTags } from "@/lib/cache";

/**
 * Cache invalidation is NOT part of the publication transaction: revalidateTag() is a
 * call to the hosting platform, not SQL, and describing it as atomic with PostgreSQL
 * would be wrong.
 *
 * Best effort with a log, and NO retry. A retry held in memory does not survive the end
 * of the lambda, so it would buy the appearance of a guarantee and nothing else. A lost
 * invalidation leaves the page stale until its cacheLife profile expires, which is a
 * known and bounded defect. An outbox table is what fixes it properly, and it belongs to
 * no lot yet.
 *
 * Throwing here would be worse than logging: the transaction is already committed, so the
 * caller would believe the publication failed when it succeeded.
 */
export function invalidateMeasureTags(
  measureId: string,
  electionId: string,
  {
    visibilityReduced = false,
    candidacyId = null,
  }: {
    visibilityReduced?: boolean;
    candidacyId?: string | null;
  } = {}
): void {
  try {
    // The election tag reaches fact-check contexts, including an empty programme block.
    // The narrow tag reaches sitemap shard 6 without purging other page families.
    const tags = [
      `measure:${measureId}`,
      `election-measures:${electionId}`,
      "factcheck-programmes",
    ];
    if (visibilityReduced && candidacyId) {
      // Other fiches can display this candidacy's measures as related suggestions.
      tags.push(`candidacy-measure-visibility:${candidacyId}`);
    }
    revalidateTags(tags, visibilityReduced ? { expire: 0 } : undefined);
  } catch (error) {
    // The only trace of a lost invalidation, which leaves a page stale until its
    // cacheLife profile expires.
    // eslint-disable-next-line no-console -- deliberate ops signal
    console.error("[measures] cache invalidation failed for", measureId, error);
  }
}

/**
 * Refreshes the public pages of these measures and nothing else, for a write that no listing, count
 * or fact-check shows. Expires at once: a link removed by a reviewer must not be served one more time.
 * Same best effort as above: the transaction is already committed.
 */
export function invalidateMeasurePages(measureIds: string[]): void {
  try {
    revalidateTags(
      measureIds.map((id) => `measure:${id}`),
      { expire: 0 }
    );
  } catch (error) {
    // eslint-disable-next-line no-console -- deliberate ops signal
    console.error("[measures] cache invalidation failed for", measureIds.join(", "), error);
  }
}
