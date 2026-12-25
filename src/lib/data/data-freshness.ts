import "server-only";
import { db } from "@/lib/db";
import { getPublishedAffairWhere } from "@/lib/affairs/public-filters";
import { getPublicFactCheckWhere, PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import {
  FRESHNESS_DATASETS,
  buildDatasetFreshness,
  latestSyncFor,
  type DataFreshnessReport,
  type FreshnessDatasetId,
  type FreshnessFacts,
} from "@/config/data-freshness";

/**
 * Freshness of the public datasets, for /docs/api#fraicheur and /api/fraicheur.
 *
 * Deliberately not a `"use cache"` boundary. A sync pass that changed nothing writes its
 * `lastSyncAt` without purging any tag (downstream work follows real changes), so a tagged entry
 * under the `synced` profile would show a pass up to a day old. Both readers are ISR routes with
 * `revalidate = 3600`: these five aggregates run at most once an hour per route.
 */

/** Sync keys are suffixed per legislature or session: a few dozen rows, bounded for safety. */
const SYNC_ROWS_LIMIT = 200;

async function querySyncRows(): Promise<{ sourceKey: string; lastSyncAt: Date | null }[]> {
  const prefixes = FRESHNESS_DATASETS.flatMap((dataset) => dataset.syncKeyPrefixes);
  if (prefixes.length === 0) return [];
  return db.syncMetadata.findMany({
    where: { OR: prefixes.map((prefix) => ({ sourceKey: { startsWith: prefix } })) },
    select: { sourceKey: true, lastSyncAt: true },
    orderBy: { lastSyncAt: "desc" },
    take: SYNC_ROWS_LIMIT,
  });
}

async function queryContentFacts(): Promise<
  Record<FreshnessDatasetId, Omit<FreshnessFacts, "lastSuccessfulSync">>
> {
  const [scrutins, affairs, profiles, factchecks] = await Promise.all([
    // A new scrutin is the change that matters here. `updatedAt` moves every day as analyses are
    // regenerated, which would make the date useless.
    db.scrutin.aggregate({ _max: { createdAt: true, votingDate: true } }),
    db.affair.aggregate({
      where: { ...getPublishedAffairWhere(), politician: PUBLIC_POLITICIAN_WHERE },
      _max: { updatedAt: true },
    }),
    // `contentUpdatedAt` moves only when the public document of a profile differs.
    db.politicianProfileSnapshot.aggregate({
      where: { politician: PUBLIC_POLITICIAN_WHERE },
      _max: { contentUpdatedAt: true },
    }),
    // `updatedAt`, not `createdAt`: a corrected verdict or a late publication is a change.
    db.factCheck.aggregate({
      where: getPublicFactCheckWhere(),
      _max: { updatedAt: true, publishedAt: true },
    }),
  ]);

  return {
    votes: {
      lastContentChange: scrutins._max.createdAt,
      latestItemDate: scrutins._max.votingDate,
    },
    affaires: { lastContentChange: affairs._max.updatedAt, latestItemDate: null },
    elus: { lastContentChange: profiles._max.contentUpdatedAt, latestItemDate: null },
    factchecks: {
      lastContentChange: factchecks._max.updatedAt,
      latestItemDate: factchecks._max.publishedAt,
    },
  };
}

export async function getDataFreshness(now: Date = new Date()): Promise<DataFreshnessReport> {
  const [syncRows, facts] = await Promise.all([querySyncRows(), queryContentFacts()]);

  return {
    generatedAt: now.toISOString(),
    datasets: FRESHNESS_DATASETS.map((dataset) =>
      buildDatasetFreshness(
        dataset,
        {
          ...facts[dataset.id],
          lastSuccessfulSync: latestSyncFor(dataset.syncKeyPrefixes, syncRows),
        },
        now
      )
    ),
  };
}
