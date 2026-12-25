/**
 * CLI script to sync French political parties
 *
 * Sources:
 * - Local config (src/config/parties.ts): colors, display names
 * - Wikidata enrichment (dates, ideologies, logos, political positions)
 *
 * The sync itself lives in src/services/sync/partis.ts, shared with the Inngest job, so the
 * CLI and the scheduled sync can never drift apart again.
 *
 * Usage:
 *   npm run sync:partis              # Full sync (config + Wikidata)
 *   npm run sync:partis -- --config  # Only apply local config
 *   npm run sync:partis -- --stats   # Show current stats
 */

import "dotenv/config";
import { createCLI, type SyncHandler, type SyncResult } from "../src/lib/sync";
import { db } from "../src/lib/db";
import { DataSource } from "../src/generated/prisma";
import { syncPartis } from "../src/services/sync/partis";

const handler: SyncHandler = {
  name: "Politic Tracker - Party Sync",
  description: "Sync parties from local config and Wikidata",

  options: [
    {
      name: "--config",
      type: "boolean",
      description: "Only apply local config (colors, etc.)",
    },
  ],

  showHelp() {
    console.log(`
Politic Tracker - Party Sync

Data sources:
  - src/config/parties.ts (local colors, display names)
  - Wikidata (dates, ideologies, logos, positions)
    `);
  },

  async showStats() {
    const totalParties = await db.party.count();
    const withWikidata = await db.externalId.count({
      where: { source: DataSource.WIKIDATA, partyId: { not: null } },
    });
    const withPositionSource = await db.party.count({
      where: { politicalPositionSourceUrl: { not: null } },
    });

    const byPosition = await db.party.groupBy({
      by: ["politicalPosition"],
      _count: true,
      orderBy: { _count: { politicalPosition: "desc" } },
    });

    console.log("\n" + "=".repeat(50));
    console.log("Party Stats");
    console.log("=".repeat(50));
    console.log(`Total parties: ${totalParties}`);
    console.log(`With Wikidata ID: ${withWikidata}`);
    console.log(`Position with a source link: ${withPositionSource}`);
    console.log("\nBy political position:");
    for (const p of byPosition) {
      console.log(`  ${p.politicalPosition || "Unknown"}: ${p._count}`);
    }
  },

  async sync(options): Promise<SyncResult> {
    const { dryRun = false, config = false } = options;

    if (dryRun) {
      console.log(
        `[DRY-RUN] Would sync parties ${config ? "(config only)" : "(config + Wikidata)"}`
      );
      return {
        success: true,
        duration: 0,
        stats: { configUpdated: 0, wikidataUpdated: 0, wikidataCreated: 0, skipped: 0 },
        errors: [],
      };
    }

    const { errors, ...stats } = await syncPartis({ configOnly: Boolean(config) });

    return {
      success: errors.length === 0,
      duration: 0,
      stats,
      errors,
    };
  },
};

createCLI(handler);
