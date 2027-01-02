/**
 * Imports the registers of déports of the Assemblée nationale and the Sénat.
 *
 * Usage:
 *   npm run sync:deports              # Import
 *   npm run sync:deports -- --dry-run # Read, match and report, write nothing
 */

import "dotenv/config";
import { createCLI, syncMetadata, type SyncHandler, type SyncResult } from "../src/lib/sync";
import { syncDeports } from "../src/services/interests/sync-deports";

const handler: SyncHandler = {
  name: "Poligraph - Registres des déports",
  description: "Import des déports déclarés par les parlementaires",

  showHelp() {
    console.log(`
Poligraph - Registres des déports

Sources : registre des déports de l'Assemblée nationale, registre du Sénat (data.senat.fr)
Le motif déclaré n'est jamais importé.
    `);
  },

  async showStats() {
    console.log("Pas de statistiques séparées : lancez avec --dry-run pour un rapport.");
  },

  async sync(options): Promise<SyncResult> {
    const { dryRun = false } = options;
    const result = await syncDeports({ dryRun });
    const errors = result.chambers.flatMap((c) =>
      c.skipped ? [`${c.chamber} : ${c.skipped}`] : []
    );
    // A run succeeds when at least one register was read; the other is retried next time.
    const success = errors.length < result.chambers.length;

    for (const chamber of result.chambers) {
      if (chamber.unmatched.length > 0) {
        console.log(`\n${chamber.chamber} : ${chamber.unmatched.length} ligne(s) non rattachée(s)`);
        for (const name of chamber.unmatched.slice(0, 20)) console.log(`  - ${name}`);
      }
    }
    // Profiles are refreshed by the service, through the profile documents: no page tag to purge.
    if (!dryRun && success) {
      await syncMetadata.markCompleted("deports", {
        itemCount: result.chambers.reduce((n, c) => n + c.read, 0),
      });
    }

    return {
      success,
      duration: 0,
      stats: Object.fromEntries(
        result.chambers.flatMap((c) => [
          [`${c.chamber}.read`, c.read],
          [`${c.chamber}.matched`, c.matched],
          [`${c.chamber}.created`, c.created],
          [`${c.chamber}.updated`, c.updated],
          [`${c.chamber}.gone`, c.gone],
        ])
      ),
      errors,
    };
  },
};

createCLI(handler);
