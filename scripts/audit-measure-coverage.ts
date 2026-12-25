#!/usr/bin/env tsx
/**
 * Read-only audit: pages of the candidates' official sites never used as a measure source, or
 * changed since we last read them. Reads the database of `.env` and the sites registered in
 * `src/config/candidats-sources-programme.ts`; writes nothing in the database.
 *
 *   npm run measures:audit-coverage                          # every declared candidacy
 *   npm run measures:audit-coverage -- --candidat david-lisnard   # one, every page listed
 *   npm run measures:audit-coverage -- --sans-reseau        # database only, no site fetched
 *   npm run measures:audit-coverage -- --sortie rapport.md  # write the report to a file
 *
 * Method: docs/editorial/import-mesures-methode.md.
 */
import { writeFile } from "node:fs/promises";
import { db } from "@/lib/db";
import { formaterRapportCouverture } from "@/lib/measures/coverage-audit";
import { auditerCouvertureMesures } from "@/services/measures/coverage-audit";

function valeur(nom: string): string | undefined {
  const index = process.argv.indexOf(`--${nom}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main(): Promise<void> {
  const candidat = valeur("candidat");
  const sortie = valeur("sortie");
  const audits = await auditerCouvertureMesures({
    candidat,
    sansReseau: process.argv.includes("--sans-reseau"),
  });
  if (candidat && audits.length === 0) {
    console.error(`Aucune candidature déclarée pour la fiche « ${candidat} ».`);
    process.exitCode = 1;
    return;
  }
  const rapport = formaterRapportCouverture(
    audits,
    new Date(),
    candidat ? Number.POSITIVE_INFINITY : undefined
  );
  if (sortie) {
    await writeFile(sortie, rapport, "utf8");
    console.log(`Rapport écrit dans ${sortie}`);
  } else {
    console.log(rapport);
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
