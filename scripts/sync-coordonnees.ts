/**
 * Coordonnées officielles des mairies, conseils départementaux et conseils régionaux, lues dans
 * l'Annuaire de l'administration (DILA, Licence Ouverte) vers TerritoireCoordonnees.
 *
 * Aperçu par défaut : lit l'annuaire et compte ce qui changerait, sans rien écrire. Avec --write,
 * écrit les seules fiches que l'annuaire a modifiées depuis la copie en base et retire celles
 * qu'il ne donne plus. Relancer sur le même annuaire n'écrit rien.
 *
 * Usage :
 *   npx tsx --env-file=.env scripts/sync-coordonnees.ts
 *   npx tsx --env-file=.env scripts/sync-coordonnees.ts --write
 */
import "dotenv/config";
import { db } from "@/lib/db";
import { syncCoordonneesTerritoires } from "@/services/sync/coordonnees-territoires";

async function main() {
  const write = process.argv.includes("--write");
  console.log(`Coordonnées des territoires${write ? "" : " [APERÇU, aucune écriture]"}`);
  const r = await syncCoordonneesTerritoires({ dryRun: !write });
  console.log(`  table présente : ${r.tableReady ? "oui" : "non (SQL manuel à appliquer)"}`);
  console.log(`  lignes de l'annuaire : ${r.lignesSource}, fiches retenues : ${r.fichesRetenues}`);
  console.log(`  fiches d'un code absent de la base : ${r.codesInconnus}`);
  console.log(
    `  territoires à plusieurs fiches, laissés sans fiche : ${r.ambigues.length}${
      r.ambigues.length ? ` (${r.ambigues.slice(0, 10).join(" ")})` : ""
    }`
  );
  console.log(`  en base : ${r.enBase}, inchangées : ${r.inchangees}`);
  console.log(`  à écrire : ${r.aEcrire}, à retirer : ${r.aRetirer.length}`);
  if (write) console.log(`  écrites : ${r.ecrites}, retirées : ${r.retirees}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
