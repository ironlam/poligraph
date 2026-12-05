import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { db } from "../src/lib/db";
import { parseCLIOptions } from "../src/lib/cli/parse-options";
import { MAX_THEME_RECLASSIFICATION_BATCH_SIZE } from "../src/lib/measures/theme-reclassification";
import {
  isHistoricalPresidentialTheme,
  PRESIDENTIELLE_2027_SLUG,
} from "../src/lib/presidentielle/themes";
import {
  applyHistoricalThemeReport,
  DEFAULT_MIN_CONFIDENCE,
  generateHistoricalThemeDryRun,
  parseHistoricalThemeReport,
} from "../src/services/measures/historical-theme-reclassification";
import { revalidateRemoteCache } from "./lib/revalidate-cache";

/**
 * Empties a historical presidential theme, one lot of at most 100 measures at a time.
 *
 *   npm run measures:reclassify-historical-theme -- --dry-run --theme=EDUCATION_CULTURE
 *   npm run measures:reclassify-historical-theme -- --apply --report=.tmp/measure-theme-reclassification/<id>.json
 *
 * The dry run writes nothing in the database. Measures the classifier is unsure about stay in the
 * historical theme: a human reclassifies them from the admin page of the measure.
 */
const REPORT_DIRECTORY = resolve(process.cwd(), ".tmp/measure-theme-reclassification");

const OPTION_DEFINITIONS = [
  { name: "--theme", type: "string" },
  { name: "--election", type: "string" },
  { name: "--limit", type: "number" },
  { name: "--after", type: "string" },
  { name: "--min-confidence", type: "number" },
  { name: "--report", type: "string" },
  { name: "--dry-run", type: "boolean" },
  { name: "--apply", type: "boolean" },
] as const;

function resolveReportPath(rawPath: string): string {
  const resolved = resolve(process.cwd(), rawPath);
  if (!resolved.startsWith(`${REPORT_DIRECTORY}${sep}`)) {
    throw new Error(`Le rapport doit se trouver dans ${REPORT_DIRECTORY}`);
  }
  return resolved;
}

async function dryRun(options: ReturnType<typeof parseCLIOptions>): Promise<void> {
  if (typeof options.theme !== "string" || !isHistoricalPresidentialTheme(options.theme)) {
    throw new Error("--theme attend un ancien thème : SOCIAL_TRAVAIL ou EDUCATION_CULTURE");
  }
  if (options.report !== undefined) throw new Error("--report est réservé au mode --apply");
  const limit = options.limit ?? MAX_THEME_RECLASSIFICATION_BATCH_SIZE;
  if (
    typeof limit !== "number" ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_THEME_RECLASSIFICATION_BATCH_SIZE
  ) {
    throw new Error(
      `--limit doit être un entier compris entre 1 et ${MAX_THEME_RECLASSIFICATION_BATCH_SIZE}`
    );
  }
  const minConfidence = options.minConfidence ?? DEFAULT_MIN_CONFIDENCE;
  if (typeof minConfidence !== "number" || minConfidence < 0.5 || minConfidence > 1) {
    throw new Error("--min-confidence doit être compris entre 0.5 et 1");
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY doit être définie dans .env");
  }

  const report = await generateHistoricalThemeDryRun({
    electionSlug:
      typeof options.election === "string" ? options.election : PRESIDENTIELLE_2027_SLUG,
    theme: options.theme,
    limit,
    minConfidence,
    ...(typeof options.after === "string" ? { after: options.after } : {}),
  });

  mkdirSync(REPORT_DIRECTORY, { recursive: true });
  const reportPath = resolve(REPORT_DIRECTORY, `${report.runId}.json`);
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });

  const moves = report.decisions.filter((decision) => decision.outcome === "MOVE");
  const byTarget = new Map<string, number>();
  for (const decision of moves) {
    byTarget.set(decision.targetTheme!, (byTarget.get(decision.targetTheme!) ?? 0) + 1);
  }
  console.log(
    `${report.remainingBefore} mesure(s) dans l'ancien thème ${report.parameters.theme}.`
  );
  console.log(`${report.decisions.length} mesure(s) classée(s) dans ce lot.`);
  for (const [target, count] of byTarget) console.log(`  ${count} vers ${target}`);
  console.log(`  ${report.decisions.length - moves.length} à revoir à la main`);
  if (report.nextAfter) console.log(`Lot suivant : --after ${report.nextAfter}`);
  console.log(`Rapport : ${reportPath}`);
}

async function apply(options: ReturnType<typeof parseCLIOptions>): Promise<void> {
  if (typeof options.report !== "string") throw new Error("--report est requis avec --apply");
  const rawReport = readFileSync(resolveReportPath(options.report), "utf8");
  const report = parseHistoricalThemeReport(JSON.parse(rawReport));
  if (typeof options.theme === "string" && options.theme !== report.parameters.theme) {
    throw new Error("--theme ne correspond pas au rapport");
  }

  const result = await applyHistoricalThemeReport(rawReport);
  console.log(
    `${result.changedCount} mesure(s) reclassée(s), ${result.unchangedCount} déjà à jour, ${result.leftForReview} laissée(s) à revoir.`
  );
  for (const failure of result.failures) {
    console.log(
      `  Échec ${failure.measureId} : ${failure.message}${failure.stale ? " (modifiée depuis le rapport)" : ""}`
    );
  }

  if (result.changedCount === 0) return;
  // A script runs outside the Next.js runtime: the in-process invalidation cannot reach the
  // deployed cache, so the tags are posted to the site.
  const election = await db.election.findUnique({
    where: { slug: report.parameters.election },
    select: { id: true },
  });
  const tags = ["factcheck-programmes", ...(election ? [`election-measures:${election.id}`] : [])];
  try {
    await revalidateRemoteCache(tags);
    console.log(`Cache invalidé : ${tags.join(", ")}`);
  } catch (error) {
    console.log(
      `Cache non invalidé (${error instanceof Error ? error.message : String(error)}). Les pages se mettent à jour sous 24 h, ou tout de suite avec : npm run cache:revalidate`
    );
  }
}

async function main(): Promise<void> {
  const options = parseCLIOptions(process.argv.slice(2), OPTION_DEFINITIONS);
  if ((options.dryRun === true) === (options.apply === true)) {
    throw new Error("Choisir exactement un mode parmi --dry-run et --apply");
  }
  if (options.dryRun === true) await dryRun(options);
  else await apply(options);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
