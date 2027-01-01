import type { SelectableCacheTag } from "@/lib/cache-tags";

/**
 * The sitemap shard ids. `generateSitemaps`, the shard switch of `src/app/sitemap.ts` and the
 * sitemap list of `src/app/robots.ts` all derive from this one list.
 */
export const SITEMAP_SHARD_IDS = [0, 1, 2, 3, 4, 5, 6] as const;
export type SitemapShardId = (typeof SITEMAP_SHARD_IDS)[number];

/**
 * The cache tags each sitemap shard depends on.
 *
 * `src/app/sitemap.ts` declares these on its `"use cache"` entries so ordinary
 * entity invalidation reaches the sitemap. Without them the shards were
 * build-time artefacts: unpublishing an affair left its URL announced to
 * crawlers until the next deploy (#572).
 *
 * Keep in sync with the builders in `src/app/sitemap.ts`.
 */
export const SITEMAP_SHARD_TAGS = {
  // Static pages + indexable politicians. A profile can be indexable solely
  // because it carries a published affair or a fact-check, so those tags
  // belong here as much as "politicians" does.
  // "gouvernements": the published governments listed at the end of the shard.
  // "changelog": the lastmod of /changelog is the date of its latest published entry.
  0: ["politicians", "affairs", "factchecks", "gouvernements", "changelog"],
  // Affair pages, party pages, elections, departments. "parrainages": the presentation pages
  // listed with the elections, whose lastmod is the latest publication of the list.
  // "speaking-time": the presidential speaking time page, listed from the first Arcom file.
  1: ["affairs", "parties", "elections", "parrainages", "speaking-time"],
  // Dossiers + parliamentary groups. "votes" is the tag the groups listing carries
  // (getGroupesListing), so a group that loses its last member leaves with it.
  2: ["dossiers", "votes"],
  3: ["votes"],
  // Communes carrying a 2026 candidacy. Frozen data, hence the frozen tag.
  4: ["elections-municipales-2026"],
  // Territoires entry, regions and indexable communes. "politicians": a commune enters or leaves
  // with its mayor's publication; "territoires": the operator purge of the section; "elections":
  // the elections sub-page is listed only for communes with recorded results.
  5: ["politicians", "territoires", "elections"],
  // Indexable fact-checks. "politicians": the author's publication and current party; "votes": the
  // claim-day block; "elections": the presidential candidacy block.
  // "factcheck-programmes": publication changes can add or remove the claim-specific block.
  6: ["factchecks", "politicians", "votes", "elections", "factcheck-programmes"],
} as const satisfies Record<SitemapShardId, readonly SelectableCacheTag[]>;

/**
 * Shards an affair can appear in, directly or through the profile it keeps
 * indexable. Depublishing an affair must reach every one of them.
 */
export const AFFAIR_BEARING_SHARDS = [0, 1] as const;
