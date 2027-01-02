/**
 * Imports the HATVP directory of interest representatives: every organisation, and the activities
 * a rule ties to a legislative dossier.
 *
 * Usage:
 *   npm run sync:hatvp-repertoire              # Import
 *   npm run sync:hatvp-repertoire -- --dry-run # Read and report, write nothing
 *
 * The file is read as a stream (about 140 MB). The run writes nothing when the file looks
 * truncated or reshaped, or when more than 5 % of the stored organisations disappeared.
 */

import "dotenv/config";
import { createCLI, syncMetadata, type SyncHandler, type SyncResult } from "../src/lib/sync";
import { syncHatvpRegistry } from "../src/services/interests/sync-hatvp-registry";
import { revalidateRemoteCache } from "./lib/revalidate-cache";

const handler: SyncHandler = {
  name: "Poligraph - Répertoire HATVP",
  description: "Import du répertoire des représentants d'intérêts",

  showHelp() {
    console.log(`
Poligraph - Répertoire des représentants d'intérêts (HATVP, Licence Ouverte)

Importe les organisations et les actions déclarées sur un dossier législatif identifié.
Les personnes et contacts du répertoire ne sont jamais lus.
    `);
  },

  async showStats() {
    console.log("Pas de statistiques séparées : lancez avec --dry-run pour un rapport.");
  },

  async sync(options): Promise<SyncResult> {
    const { dryRun = false } = options;
    const result = await syncHatvpRegistry({ dryRun });

    if (!dryRun && result.changedDossierIds.length > 0) {
      await revalidateRemoteCache(["declared-interests"]).catch((error) => {
        console.warn(`Cache purge failed (${error}); purge "declared-interests" by hand`);
      });
    }
    if (!dryRun) {
      await syncMetadata.markCompleted("hatvp-repertoire", {
        itemCount: result.organizationsRead,
      });
    }

    const { changedDossierIds, ...counts } = result;
    return {
      success: true,
      duration: 0,
      stats: { ...counts, dossiersChanged: changedDossierIds.length },
      errors: [],
    };
  },
};

createCLI(handler);
