/**
 * Data freshness, as shown to API users on /docs/api#fraicheur and served by /api/fraicheur.
 *
 * One entry per public dataset. Each entry says how often the dataset is expected to move, which
 * sync records count as a successful pass, and after how long without one the dataset is late.
 *
 * The figures are global to a dataset: a day, never a list of the records that changed, nor a
 * count of them. Keep it that way: the affairs dataset names people.
 */

export type FreshnessDatasetId = "votes" | "affaires" | "elus" | "factchecks";

/**
 * - `on_schedule`: the last successful pass is within the expected delay.
 * - `late`: no successful pass within the expected delay.
 * - `not_tracked`: the dataset has no automated pass recorded in the database (manual
 *   validation, or a job that does not write its runs there).
 */
export type FreshnessStatus = "on_schedule" | "late" | "not_tracked";

export interface FreshnessDatasetConfig {
  id: FreshnessDatasetId;
  label: string;
  /** Expected cadence, in words, as shown in the table. */
  cadence: string;
  /**
   * `SyncMetadata.sourceKey` prefixes whose `lastSyncAt` is written by a successful pass. Keys are
   * suffixed per legislature or session (`votes-an-zip:17`, `votes-senat:2026`), hence prefixes.
   * Only keys written by a pass that actually read its source belong here. Empty when no such
   * pass is recorded.
   */
  syncKeyPrefixes: readonly string[];
  /** Hours without a successful pass after which the dataset is `late`. Null when not tracked. */
  lateAfterHours: number | null;
  /** Public endpoints that serve the dataset. */
  endpoints: readonly string[];
}

export const FRESHNESS_DATASETS: readonly FreshnessDatasetConfig[] = [
  {
    id: "votes",
    label: "Votes parlementaires",
    cadence: "Quotidienne (Assemblée et Sénat)",
    // AN: the daily pass writes `votes-an-zip:<leg>:recent`, the full archive `votes-an-zip:<leg>`.
    // Senate: `votes-senat:reachable` is written each time the list of scrutins was read.
    syncKeyPrefixes: ["votes-an-zip:", "votes-senat:"],
    lateAfterHours: 72,
    endpoints: ["/api/votes", "/api/export/votes"],
  },
  {
    id: "affaires",
    label: "Affaires judiciaires",
    cadence: "Continue, après validation humaine de chaque fiche",
    syncKeyPrefixes: [],
    lateAfterHours: null,
    endpoints: ["/api/affaires", "/api/export/affaires"],
  },
  {
    id: "elus",
    label: "Élus et mandats",
    cadence: "Hebdomadaire (Assemblée, Sénat, gouvernement)",
    syncKeyPrefixes: [],
    lateAfterHours: null,
    endpoints: [
      "/api/politiques",
      "/api/mandats",
      "/api/export/politiques",
      "/api/export/identifiants",
    ],
  },
  {
    id: "factchecks",
    label: "Fact-checks",
    cadence: "Quotidienne",
    // The sync writes only its rotation cursor, advanced even when every search failed: that is
    // not a successful pass. Untracked until the sync records one.
    syncKeyPrefixes: [],
    lateAfterHours: null,
    endpoints: ["/api/factchecks", "/api/export/factchecks"],
  },
];

/** What the database says about one dataset. */
export interface FreshnessFacts {
  /** Most recent successful pass among the dataset's sync keys. */
  lastSuccessfulSync: Date | null;
  /** Most recent change to a public record of the dataset. */
  lastContentChange: Date | null;
  /** Calendar date of the most recent item (vote day, fact-check publication). */
  latestItemDate: Date | null;
}

export interface DatasetFreshness {
  id: FreshnessDatasetId;
  label: string;
  cadence: string;
  status: FreshnessStatus;
  /** ISO 8601 instant, or null. */
  lastSuccessfulSync: string | null;
  /** `AAAA-MM-JJ`, Paris day. A day, not an instant, on purpose. */
  lastContentChange: string | null;
  /** `AAAA-MM-JJ`, or null when the dataset has no natural item date. */
  latestItemDate: string | null;
  endpoints: readonly string[];
}

export interface DataFreshnessReport {
  /** ISO 8601 instant at which the report was computed. */
  generatedAt: string;
  datasets: DatasetFreshness[];
}

const PARIS_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Instant -> `AAAA-MM-JJ` as read in Paris. */
export function toParisDay(date: Date): string {
  return PARIS_DAY.format(date);
}

/** Calendar date stored at midnight UTC -> `AAAA-MM-JJ`, never shifted by a timezone. */
export function toCalendarDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Most recent `lastSyncAt` among rows whose key starts with one of the prefixes. */
export function latestSyncFor(
  prefixes: readonly string[],
  rows: readonly { sourceKey: string; lastSyncAt: Date | null }[]
): Date | null {
  let latest: Date | null = null;
  for (const row of rows) {
    if (!row.lastSyncAt) continue;
    if (!prefixes.some((prefix) => row.sourceKey.startsWith(prefix))) continue;
    if (latest === null || row.lastSyncAt > latest) latest = row.lastSyncAt;
  }
  return latest;
}

export function computeFreshnessStatus(
  config: Pick<FreshnessDatasetConfig, "lateAfterHours">,
  lastSuccessfulSync: Date | null,
  now: Date
): FreshnessStatus {
  if (config.lateAfterHours === null) return "not_tracked";
  if (lastSuccessfulSync === null) return "late";
  const hours = (now.getTime() - lastSuccessfulSync.getTime()) / 3_600_000;
  if (hours > config.lateAfterHours) return "late";
  return "on_schedule";
}

export function buildDatasetFreshness(
  config: FreshnessDatasetConfig,
  facts: FreshnessFacts,
  now: Date
): DatasetFreshness {
  // A dataset whose passes are not recorded never reports one, even if a key happened to match.
  const tracked = config.lateAfterHours !== null;
  const lastSync = tracked ? facts.lastSuccessfulSync : null;

  return {
    id: config.id,
    label: config.label,
    cadence: config.cadence,
    status: computeFreshnessStatus(config, lastSync, now),
    lastSuccessfulSync: lastSync ? lastSync.toISOString() : null,
    lastContentChange: facts.lastContentChange ? toParisDay(facts.lastContentChange) : null,
    latestItemDate: facts.latestItemDate ? toCalendarDay(facts.latestItemDate) : null,
    endpoints: config.endpoints,
  };
}

/** Labels of the status, for the table. */
export const FRESHNESS_STATUS_LABELS: Record<FreshnessStatus, string> = {
  on_schedule: "À jour",
  late: "En retard",
  not_tracked: "Non suivie",
};

/**
 * Notice given before a breaking change to the API (a field or route removed or renamed, a type
 * or meaning changed). Additions are announced without notice.
 */
export const API_BREAKING_CHANGE_NOTICE_DAYS = 90;
