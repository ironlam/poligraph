/**
 * Aligns the Sénat scrutins already stored on their official page: dossier, title, type.
 *
 * The daily import now reads the dossier link of each scrutin page. The scrutins imported
 * before that have no dossier, and some keep an undecoded « &laquo; » in their title or a type
 * computed before the classifier knew the « amendent » typo. This re-reads each page once.
 * Votes, counts and slugs are not touched, so no public address moves.
 *
 * Report-only by default. `--apply` writes to the production database (.env and .env.prod
 * point at the same Supabase instance) and needs `--confirm-production`. Do not run in CI.
 * Safe to run again: an aligned scrutin produces no write.
 *
 * Usage:
 *   npm run backfill:senat-scrutin-dossiers
 *   npm run backfill:senat-scrutin-dossiers -- --limit=20
 *   npm run backfill:senat-scrutin-dossiers:apply
 */
import "dotenv/config";

export interface BackfillSenateArgs {
  apply: boolean;
  limit?: number;
  onlyUnlinked: boolean;
}

export function parseArgs(argv: string[]): BackfillSenateArgs {
  const apply = argv.includes("--apply");
  if (apply && !argv.includes("--confirm-production")) {
    throw new Error("--apply requires --confirm-production (this DB is production)");
  }
  const rawLimit = argv.find((arg) => arg.startsWith("--limit="))?.split("=")[1];
  const limit = rawLimit === undefined ? undefined : Number(rawLimit);
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
    throw new Error(`--limit must be a positive integer, got: ${rawLimit}`);
  }
  return { apply, limit, onlyUnlinked: argv.includes("--only-unlinked") };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { refreshSenateScrutinsFromSource } = await import("@/services/sync/scrutins-senat");

  console.log(args.apply ? "Mode: APPLY (production writes)" : "Mode: report only");
  const stats = await refreshSenateScrutinsFromSource(args);

  console.log(`Pages lues            : ${stats.read}`);
  console.log(`Scrutins à modifier   : ${stats.changed}`);
  console.log(`  dossier rattaché    : ${stats.linked}`);
  console.log(`  titre corrigé       : ${stats.retitled}`);
  console.log(`  type corrigé        : ${stats.retyped}`);
  console.log(`Dossier du Sénat absent de la base : ${stats.unmatchedDossier}`);
  if (stats.errors.length > 0) {
    console.log(`Erreurs (${stats.errors.length}) :`);
    for (const error of stats.errors.slice(0, 20)) console.log(`  - ${error}`);
  }
  if (!args.apply) console.log("\nRien n'a été écrit. Relancer avec --apply --confirm-production.");
  process.exit(stats.errors.length > 0 ? 1 : 0);
}

// Guarded so importing this module never touches the database or the network.
if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
