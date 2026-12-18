/**
 * The anomaly vocabulary is the audit's vocabulary, deliberately: same strings as the rules
 * of `src/lib/measures/audit.ts`, so the queue and the command name the same defect the same
 * way. A test asserts every code below appears literally in that file.
 *
 * These fourteen are the rules derivable from a measure and its revisions. The audit's other
 * rules cross other tables (candidacy, programme edition, search index, qualifications,
 * assessments); recomputing them here would duplicate the audit inside a page.
 */
export const MODERATION_ANOMALY_CODES = [
  "published_revision_foreign",
  "published_revision_unreviewed",
  "published_revision_unpublished",
  "published_revision_superseded",
  "published_revision_without_source",
  "published_revision_discarded",
  "published_without_revision",
  "depublished_without_reason",
  "multiple_published_revisions",
  "orphan_active_draft",
  "latest_revision_foreign",
  "latest_revision_discarded",
  "withdrawn_without_source",
  "withdrawal_source_without_date",
] as const;

export type ModerationAnomalyCode = (typeof MODERATION_ANOMALY_CODES)[number];

/**
 * Every reason the public read would leave this measure out, one entry per unmet condition
 * of PUBLIC_MEASURE_WHERE in `src/lib/data/measures.ts`.
 *
 * Reasons rather than a boolean, because "published but invisible" is useless to a moderator
 * without the why. And they are NOT the anomaly list: an anomaly is data that should not
 * exist, a blocker is a condition that is not met. A depublished measure has a blocker and
 * no anomaly; a published revision carrying `discardedAt` has a blocker that the audit has
 * no rule for at all.
 */
export const VISIBILITY_BLOCKERS = [
  "status_not_published",
  "no_published_pointer",
  "pointer_not_found",
  "revision_unreviewed",
  "revision_never_published",
  "revision_superseded",
  "revision_discarded",
  "revision_without_source",
] as const;

export type VisibilityBlocker = (typeof VISIBILITY_BLOCKERS)[number];
