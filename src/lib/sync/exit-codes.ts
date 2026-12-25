/**
 * Exit code of a sync whose source could not be reached, when nothing is lost by waiting:
 * a later run catches up (EX_TEMPFAIL from sysexits.h).
 *
 * The daily orchestrator (scripts/sync-daily.ts) reports such a step as deferred instead of
 * failed. Kept free of imports so that the orchestrator can read it without loading the DB.
 */
export const DEFERRED_EXIT_CODE = 75;
