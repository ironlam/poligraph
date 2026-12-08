/**
 * CLI script to sync HATVP declarations
 *
 * Usage:
 *   npm run sync:hatvp              # Full sync
 *   npm run sync:hatvp -- --stats   # Show current stats
 *   npm run sync:hatvp -- --dry-run # Match and report, write nothing
 */

import "dotenv/config";
import { createCLI, syncMetadata, type SyncHandler, type SyncResult } from "../src/lib/sync";
import { syncHATVP, getHATVPStats, getSyncStats } from "../src/services/sync";
import { revalidateRemoteCache } from "./lib/revalidate-cache";

const handler: SyncHandler = {
  name: "Politic Tracker - HATVP Sync",
  description: "Import HATVP declarations",

  showHelp() {
    console.log(`
Politic Tracker - HATVP Declarations Sync

Data source: HATVP Open Data (hatvp.fr)
Imports: Déclarations de patrimoine et d'intérêts
    `);
  },

  async showStats() {
    const [hatvpStats, globalStats] = await Promise.all([getHATVPStats(), getSyncStats()]);

    console.log("\n" + "=".repeat(50));
    console.log("HATVP Stats");
    console.log("=".repeat(50));
    console.log(`Total politicians: ${globalStats.politicians}`);
    console.log(`Total parties: ${globalStats.parties}`);
    console.log(`Current mandates: ${globalStats.currentMandates}`);
    console.log(`\nTotal declarations: ${hatvpStats.totalDeclarations}`);
    console.log(`Politicians with declarations: ${hatvpStats.politiciansWithDeclarations}`);
  },

  async sync(options): Promise<SyncResult> {
    const { dryRun = false } = options;

    // A dry run does the whole reading and matching, and writes nothing: its report is what a
    // real run would do.
    const result = await syncHATVP({ dryRun });

    const changed =
      result.declarationsCreated +
      result.declarationsUpdated +
      result.declarationsUnpublished +
      result.declarationsRepublished +
      result.pendingDeclarationsChanged;
    if (!dryRun && changed > 0) {
      // Non-fatal: the writes are committed, and a failed purge only means the declarations
      // pages keep their previous version until the cache window ends.
      await revalidateRemoteCache(["declarations"]).catch((error) => {
        console.warn(`Cache purge failed (${error}); purge "declarations" by hand`);
      });
    }

    // Dates the run for the pipelines page (registry key "hatvp"). A failed or dry run is not one.
    if (!dryRun && result.success) {
      await syncMetadata.markCompleted("hatvp", { itemCount: result.declarationsPlanned });
    }

    return {
      success: result.success,
      duration: 0,
      stats: {
        declarationsCreated: result.declarationsCreated,
        declarationsUpdated: result.declarationsUpdated,
        declarationsPlanned: result.declarationsPlanned,
        politiciansMatched: result.politiciansMatched,
        politiciansNotFound: result.politiciansNotFound,
        declarantsNotPublished: result.declarantsNotPublished,
        declarationsUnpublished: result.declarationsUnpublished,
        declarationsRepublished: result.declarationsRepublished,
        pendingDeclarationsPlanned: result.pendingDeclarationsPlanned,
        birthDateConflicts: result.birthDateConflicts,
        unmatchedNationalPct: Math.round(result.unmatchedNationalRate * 1000) / 10,
      },
      errors: result.errors,
    };
  },
};

createCLI(handler);
