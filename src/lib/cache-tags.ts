/**
 * The cache tag vocabulary, in one place.
 *
 * This module deliberately imports nothing. `@/lib/cache` pulls in `next/cache`
 * and is server-only; the request schemas in `@/lib/security/schemas` are reached
 * from validation code that must stay free of server internals. Both need the
 * same list, so the list lives here and neither owns it.
 *
 * Before this split, `ALL_TAGS` and the admin endpoint's allow-list were two
 * hand-copied arrays that had already drifted: "affairs" was missing from the
 * allow-list, so an operator could not purge affairs selectively (#572).
 */

/** Tags purged by a full post-sync revalidation. */
export const ALL_TAGS = [
  "politicians",
  "parties",
  "affairs",
  "votes",
  "stats",
  "dossiers",
  "factchecks",
  "elections",
] as const;

/**
 * Tags held out of `revalidateAll()`. The 2026 municipales results are frozen,
 * so a routine sync must never regenerate those pages. They stay individually
 * selectable by an operator who knows what they are doing.
 */
// "parrainages" is the presidential presentations (src/lib/data/parrainages.ts): a list changes
// only when the Conseil constitutionnel publishes, so the importer purges it by name and a
// routine sync leaves those pages alone.
export const FROZEN_TAGS = ["elections-municipales-2026", "parrainages"] as const;

/**
 * Narrow sub-tags applied ALONGSIDE a broad tag on specific data functions
 * (e.g. `getKeyVotes` is tagged both "votes" and "votes-key"). Selectable so an
 * operator can refresh just that surface (the key-votes hub, the homepage)
 * without purging the whole "votes" tag, which spans the entire site and is
 * expensive to regenerate. Held out of `revalidateAll()`: a full purge already
 * covers them through their parent tag.
 */
// "territoires" spans the Territoires readers (src/lib/data/territoires.ts), which also carry
// "politicians" and "elections": a full purge reaches them through those.
// "historical-group-positions" is the dated group counts of the scrutin page
// (src/lib/data/historical-group-positions.ts). Selectable so that a revoked run can be taken off
// the pages at once, without the site-wide "votes" purge.
// "scrutin-analysis" is the debate analysis of the scrutin page (`getScrutinAnalysis`), its only
// reader. The daily sync regenerates a few analyses per run: purging "votes" for them restaled every
// profile, listing and comparison of the site, which is where most ISR writes came from.
// "politician-votes" is the vote record of one politician on the profile (counts per legislature,
// participation, parliamentary path). Those readers depend on votes and on deputy mandates only,
// so they carry "votes" and this tag INSTEAD of "politicians": the daily sync purges "politicians"
// for prominence and publication changes, which re-ran the heaviest queries of the profile for no
// change in what they read. Purged with a mandate or a politician edit
// (`invalidateEntity`); a full purge reaches them through "votes".
// "press" is the press listing, its counters and the press block of the presidential hub. The
// daily sync purges it after the RSS import, so those readers no longer depend on "politicians"
// being purged on every run.
// "declarations" is the HATVP declarations readers (src/lib/data/declarations.ts and the
// presidential « Patrimoine et intérêts » page). The HATVP sync purges it by name after a run
// that wrote something; no other sync changes what they read.
// "newsletter" is the feed of the Substack newsletter (src/lib/data/newsletter.ts), read on the
// home page. Purged by an operator after publishing an article; otherwise the daily revalidate of
// its profile brings the new article.
// "speaking-time" is the Arcom speaking time (src/lib/data/speaking-time.ts): the profile block, the
// presidential page, the party view (/statistiques/temps-de-parole) and its line on party pages. Purged by name by `sync:temps-parole` after a run that wrote something,
// once a month out of campaign; no other sync changes what it reads.
export const NARROW_TAGS = [
  "declarations",
  "speaking-time",
  "newsletter",
  "votes-key",
  "homepage",
  "gouvernements",
  "territoires",
  "historical-group-positions",
  "changelog",
  "scrutin-analysis",
  "politician-votes",
  "press",
  "factcheck-programmes",
  // Organisations declaring an action on a dossier (HATVP directory). Also carries "dossiers".
  "declared-interests",
] as const;

export const POLITICIAN_VOTES_TAG = "politician-votes" satisfies (typeof NARROW_TAGS)[number];

/**
 * Carried by every "use cache" reader of the scrutin page (/parlement/votes/[slug]), which is kept
 * in the CDN cache, not the ISR cache. A purge with the "max" profile serves a stale entry to a
 * dynamic render, and that render would refill the CDN copy with it for a day: when the copy is
 * deleted, src/lib/cache.ts expires this tag at once, so the next render reads fresh data. Not an
 * operator tag: it only ever follows a purge of a tag those readers already carry.
 */
export const SCRUTIN_PAGE_DATA_TAG = "scrutin-page";

/** Per-scrutin tag of the debate analysis, so one regenerated analysis restales one page. */
export function scrutinAnalysisTag(scrutinId: string): string {
  return `scrutin-analysis:${scrutinId}`;
}

/**
 * Narrow tags whose readers carry no broad tag, so that a full purge does not reach them. The
 * admin screen offers them by name, and its « Tout invalider » purges them too: an operator who
 * asks for everything means every page. Held out of the post-sync `revalidateAll()`, which must
 * not regenerate them on each daily run.
 */
export const OPERATOR_STANDALONE_TAGS = [
  "declarations",
  "speaking-time",
  "newsletter",
] as const satisfies ReadonlyArray<(typeof NARROW_TAGS)[number]>;

/** Every tag an operator may name explicitly (admin endpoint, cron endpoint). */
export const SELECTABLE_TAGS = [...ALL_TAGS, ...FROZEN_TAGS, ...NARROW_TAGS] as const;

export type CacheTag = (typeof ALL_TAGS)[number];
export type SelectableCacheTag = (typeof SELECTABLE_TAGS)[number];
