/**
 * Finds the organisations cited by their authors in the exposés sommaires of AN amendments.
 *
 * Usage:
 *   npm run sync:organisations-citees              # Detect and write by difference
 *   npm run sync:organisations-citees -- --dry-run # Detect and report, write nothing
 *
 * A new name lands in the dictionary as pending (/admin/organisations) and shows nowhere until a
 * reviewer accepts it.
 */

import "dotenv/config";
import { createCLI, syncMetadata, type SyncHandler, type SyncResult } from "../src/lib/sync";
import { detectCitedOrganizations } from "../src/services/interests/detect-cited-organizations";

const handler: SyncHandler = {
  name: "Poligraph - Organisations citées",
  description: "Détection des organisations citées dans les exposés sommaires",

  showHelp() {
    console.log(`
Poligraph - Organisations citées dans les amendements

Source : exposés sommaires des amendements de l'Assemblée nationale (déjà en base).
    `);
  },

  async showStats() {
    console.log("Pas de statistiques séparées : lancez avec --dry-run pour un rapport.");
  },

  async sync(options): Promise<SyncResult> {
    const { dryRun = false } = options;
    const result = await detectCitedOrganizations({ dryRun });
    if (!dryRun) {
      await syncMetadata.markCompleted("organisations-citees", {
        itemCount: result.amendmentsWithCitation,
      });
    }
    return { success: true, duration: 0, stats: { ...result }, errors: [] };
  },
};

createCLI(handler);
