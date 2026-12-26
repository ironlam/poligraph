/**
 * Veille hebdomadaire des sources des pages territoires. Lecture seule : compare la date de la
 * dernière publication de chaque producteur à ce que Poligraph détient, et compte les brouillons
 * à relire. N'écrit rien en base.
 *
 * Usage :
 *   npx tsx --env-file=.env scripts/veille-sources-territoires.ts [--report=chemin.md]
 *
 * Dans GitHub Actions, écrit `findings=N` dans $GITHUB_OUTPUT.
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { SITE_URL } from "@/config/site";
import { db } from "@/lib/db";
import {
  findingsOf,
  runVeilleSourcesTerritoires,
  veilleMarkdown,
} from "@/services/sync/veille-sources-territoires";

async function main() {
  const report = await runVeilleSourcesTerritoires();
  const markdown = veilleMarkdown(report, SITE_URL);
  console.log(markdown);
  const reportPath = process.argv.find((a) => a.startsWith("--report="))?.slice("--report=".length);
  if (reportPath) writeFileSync(reportPath, markdown);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `findings=${findingsOf(report)}\n`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
