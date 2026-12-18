/**
 * Types of the measures domain shared by `src/config`, `src/lib` and the components.
 * Types only: no value, no import outside the generated Prisma client.
 */

/** The stage of the editorial cycle, as opposed to the raw column value. */
export type PublicationState = "EMPTY" | "DRAFT" | "REVIEWED" | "PUBLISHED" | "DEPUBLISHED";

/** The nine descriptive states of a measure's relation to recorded votes (`deriveVoteRelation()`). */
export type VoteRelation =
  | "FAVORABLE_SAME_OBJECT"
  | "DEFAVORABLE_SAME_OBJECT"
  | "ABSTENTION_SAME_OBJECT"
  | "ABSENCE_SAME_OBJECT"
  | "DIFFERENT_POSITIONS"
  | "BROADER_TEXT"
  | "NOT_RECHECKED_SINCE_REFORMULATION"
  | "NO_VOTE_IN_SCOPE"
  | "SEARCH_NOT_DONE";

/** The three typographic tiers of `MeasureBadge`. */
export type MeasureBadgeTier = "verdict" | "qualification" | "verification";
