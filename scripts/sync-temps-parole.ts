/**
 * Speaking time recorded by the Arcom, from its files on data.gouv.fr (Licence Ouverte 2.0).
 *
 * Usage :
 *   npm run sync:temps-parole            aperçu, aucune écriture
 *   npm run sync:temps-parole -- --write écriture, puis purge du cache « speaking-time »
 *
 * Une relance sur les mêmes fichiers n'écrit rien et ne purge rien.
 */
import "dotenv/config";
import { db } from "@/lib/db";
import { syncSpeakingTime } from "@/services/sync/speaking-time";
import { revalidateRemoteCache } from "./lib/revalidate-cache";

async function main() {
  const write = process.argv.includes("--write");
  console.log(`Temps de parole Arcom${write ? " [ÉCRITURE]" : " [APERÇU, aucune écriture]"}`);

  const report = await syncSpeakingTime({ write });
  console.log(`  jeux de données lus : ${report.datasets.join(", ") || "aucun"}`);
  console.log(`  tables : ${report.tableReady ? "présentes" : "absentes (migration à appliquer)"}`);
  for (const file of report.files) {
    const detail = file.reason ?? (file.rows !== undefined ? `${file.rows} lignes` : "");
    console.log(`  [${file.status}] ${file.kind} ${file.title}${detail ? ` (${detail})` : ""}`);
  }
  const l = report.links;
  console.log(
    `  libellés : ${l.AUTO} rapprochés, ${l.OVERRIDE} revus à la main, ${l.AMBIGUOUS} homonymes, ${l.NONE} sans fiche`
  );
  if (report.linkChanges.length) {
    console.log("\n  Rapprochements qui changent (à relire) :");
    for (const change of report.linkChanges) {
      console.log(
        `  ${change.status.padEnd(9)} ${change.label}  ->  ${change.slug ?? "aucune fiche"}`
      );
    }
  }
  if (report.blockers.length) {
    console.log(`\n  BLOCAGES :\n  - ${report.blockers.join("\n  - ")}`);
  }
  console.log(`\n  écrit : ${report.written.files} fichiers, ${report.written.links} libellés`);
  if (report.changed) await purge();
  await db.$disconnect();
  if (report.blockers.length) process.exit(1);
}

// "speaking-time" is held out of the general purge: only an import that wrote something purges it.
async function purge() {
  try {
    await revalidateRemoteCache(["speaking-time"]);
    console.log("  cache « speaking-time » purgé");
  } catch (error) {
    console.error(`  purge du cache échouée : ${error instanceof Error ? error.message : error}`);
    console.error("  à relancer : npm run cache:revalidate -- speaking-time");
  }
}

main().catch(async (error) => {
  console.error(error);
  await db.$disconnect();
  process.exit(1);
});
