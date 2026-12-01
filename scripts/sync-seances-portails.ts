/**
 * Séances plénières et budgets primitifs lus sur les portails de données ouvertes des
 * collectivités (Territoires v2, D27). Fiches : src/config/veille-portails.ts.
 *
 * Aperçu par défaut : lit les portails et affiche les faits retenus, sans rien écrire. Avec
 * --write, écrit chaque fait en BROUILLON (DRAFT), à publier ou rejeter dans
 * /admin/territoires/veille. Relancer ne réécrit rien.
 * Seuls les 60 derniers jours sont lus ; --depuis=AAAA-MM-JJ remonte plus loin (reprise
 * d'historique, à décider à part).
 *
 * Usage :
 *   npx tsx --env-file=.env scripts/sync-seances-portails.ts
 *   npx tsx --env-file=.env scripts/sync-seances-portails.ts --write
 *   npx tsx --env-file=.env scripts/sync-seances-portails.ts --depuis=2026-01-01
 */
import "dotenv/config";
import { db } from "@/lib/db";
import { syncSeancesPortails } from "@/services/sync/seances-portails";

async function main() {
  const write = process.argv.includes("--write");
  console.log(`Séances des portails${write ? "" : " [APERÇU, aucune écriture]"}`);

  const depuisArg = process.argv.find((a) => a.startsWith("--depuis="))?.split("=")[1];
  const depuis = depuisArg ? new Date(`${depuisArg}T00:00:00Z`) : undefined;
  if (depuis && Number.isNaN(depuis.getTime())) throw new Error("--depuis=AAAA-MM-JJ attendu");

  const r = await syncSeancesPortails({ dryRun: !write, depuis });
  console.log(`Portails lus : ${r.portailsLus}, en erreur : ${r.portailsEnErreur.length}`);
  for (const e of r.portailsEnErreur) console.log(`  ${e}`);
  console.log(`Faits retenus : ${r.evenements.length}`);
  for (const e of r.evenements) {
    const fait =
      e.evenement.type === "BUDGET_ADOPTE" ? `budget primitif ${e.evenement.exercice}` : "séance";
    console.log(
      `  ${e.occurredOn} ${e.territoryType} ${e.territoryCode} ${fait} [${e.issue}] ${e.sourceUrl}`
    );
  }
  if (write) console.log(`Brouillons écrits : ${r.written}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
