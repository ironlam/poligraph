/**
 * Result formatting utilities for sync scripts
 *
 * Provides consistent output formatting across all sync scripts.
 */

import type { SyncResult } from "./types";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("result-formatter");

const SEPARATOR = "=".repeat(50);

/**
 * Format and display sync results
 */
export function formatResults(
  result: SyncResult,
  options?: {
    showDuration?: boolean;
    maxErrors?: number;
  }
): void {
  const { showDuration = true, maxErrors = 10 } = options ?? {};

  log.info("\n" + SEPARATOR);
  log.info("Sync Results:");
  log.info(SEPARATOR);

  if (showDuration) {
    log.info(`Duration: ${result.duration.toFixed(2)}s`);
  }

  // Display all stats
  for (const [key, value] of Object.entries(result.stats)) {
    const label = formatStatLabel(key);
    log.info(`${label}: ${value}`);
  }

  // Display errors if any
  if (result.errors.length > 0) {
    log.info(`\nErrors (${result.errors.length}):`);
    result.errors.slice(0, maxErrors).forEach((e) => log.info(`  - ${e}`));
    if (result.errors.length > maxErrors) {
      log.info(`  ... and ${result.errors.length - maxErrors} more`);
    }
  }

  log.info("\n" + SEPARATOR);
}

/**
 * Display script header
 */
export function formatHeader(
  name: string,
  options?: {
    mode?: string;
    limit?: number;
    extra?: Record<string, string>;
  }
): void {
  const { mode, limit, extra } = options ?? {};

  log.info(SEPARATOR);
  log.info(name);
  log.info(SEPARATOR);

  if (mode) {
    log.info(`Mode: ${mode}`);
  }

  if (limit) {
    log.info(`Limit: ${limit}`);
  }

  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      log.info(`${key}: ${value}`);
    }
  }

  log.info(`Started at: ${new Date().toISOString()}\n`);
}

/**
 * Convert camelCase stat key to readable label
 */
function formatStatLabel(key: string): string {
  // Common mappings
  const mappings: Record<string, string> = {
    processed: "Processed",
    created: "Created",
    updated: "Updated",
    skipped: "Skipped",
    deleted: "Deleted",
    birthDatesAdded: "Birth dates added",
    deathDatesAdded: "Death dates added",
    noDateInWikidata: "No date in Wikidata",
    politiciansProcessed: "Politicians processed",
    mandatesCreated: "Mandates created",
    mandatesSkipped: "Mandates skipped",
    alreadyHadDate: "Already had date",
  };

  if (mappings[key]) {
    return mappings[key];
  }

  // Convert camelCase to Title Case with spaces
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}
