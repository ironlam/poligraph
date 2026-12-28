/**
 * Credit (author, licence, file page) of the Wikimedia Commons portraits (#1671).
 *
 * Usage:
 *   npm run sync:photo-credits -- --dry-run   # Preview: counts and a sample, nothing written
 *   npm run sync:photo-credits                # Write the missing credits
 *
 * Only portraits without an up-to-date credit are read: a second run writes nothing.
 */

import "dotenv/config";
import { createCLI, type SyncHandler, type SyncResult } from "../src/lib/sync";
import { syncPhotoCredits } from "../src/services/sync/photo-credits";

const handler: SyncHandler = {
  name: "Poligraph - Crédits des portraits Commons",
  description: "Auteur, licence et page source des portraits Wikimedia Commons",

  showHelp() {
    console.log(`
Crédits des portraits Commons

Lit les métadonnées (extmetadata) des fichiers Commons affichés sur les fiches qui n'ont pas
encore de crédit, ou gardent celui d'une photo précédente. --dry-run n'écrit rien.
    `);
  },

  async showStats() {
    const result = await syncPhotoCredits({ dryRun: true });
    console.log(`Portraits Commons sans crédit à jour : ${result.toCredit}`);
    console.log(`Dont sans licence lisible sur Commons : ${result.withoutLicense.length}`);
  },

  async sync(options): Promise<SyncResult> {
    const { dryRun = false, limit } = options as { dryRun?: boolean; limit?: number };
    const result = await syncPhotoCredits({ dryRun, limit });

    for (const { slug, credit } of result.sample) {
      console.log(
        `  ${dryRun ? "[DRY-RUN] " : ""}${slug} : ${credit.author ?? "(auteur non indiqué)"}, ${credit.license}`
      );
    }
    if (result.withoutLicense.length > 0) {
      console.log(`\nSans licence lisible sur Commons (${result.withoutLicense.length}) :`);
      for (const name of result.withoutLicense.slice(0, 50)) console.log(`  ${name}`);
    }

    return {
      success: result.errors.length === 0,
      duration: 0,
      stats: {
        aCrediter: result.toCredit,
        credites: result.credited,
        sansLicence: result.withoutLicense.length,
      },
      errors: result.errors,
    };
  },
};

createCLI(handler);
