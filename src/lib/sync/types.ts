/**
 * Shared types for sync scripts
 */
import type { CLIOptionDefinition as ParsedCLIOptionDefinition } from "@/lib/cli/parse-options";

/**
 * Options passed to sync handlers
 */
export interface SyncOptions {
  dryRun?: boolean;
  force?: boolean;
  limit?: number;
  verbose?: boolean;
  [key: string]: unknown;
}

/**
 * Result returned by sync handlers
 */
export interface SyncResult {
  success: boolean;
  duration: number;
  stats: Record<string, number>;
  errors: string[];
  /**
   * Set when the source was unreachable and a later run catches up with no loss. The CLI then
   * exits with DEFERRED_EXIT_CODE instead of 0 (see exit-codes.ts). Ignored when success is false.
   */
  deferred?: string;
}

/**
 * CLI option definition for help display
 */
export interface CLIOptionDefinition extends ParsedCLIOptionDefinition {
  description: string;
  default?: unknown;
}

/**
 * Sync handler interface - implemented by each sync script
 */
export interface SyncHandler {
  /** Display name for the script */
  name: string;

  /** Short description shown in headers */
  description: string;

  /** Custom CLI options beyond the standard ones */
  options?: CLIOptionDefinition[];

  /** Display help message */
  showHelp(): void;

  /** Display current statistics */
  showStats(): Promise<void>;

  /** Run the sync operation */
  sync(options: SyncOptions): Promise<SyncResult>;
}
