import { db } from "../src/lib/db";
import { getMistralTokensUsed } from "../src/lib/api/mistral";
import {
  getPreviouslyProposedBudgetEffectRevisionIds,
  proposeMeasureBudgetEffect,
} from "../src/lib/measures/budget-effects";
import { parseMeasureSubtopicClassificationOptions } from "../src/lib/measures/subtopic-classification-options";
import { EURO_AMOUNT_PREFILTER_TERMS } from "../src/lib/presidentielle/declared-amounts";

/**
 * Proposes the « effet budgétaire déclaré » label of published measures that cite an amount in
 * euros. Writes SUGGESTED rows only: nothing becomes public before a review in
 * /admin/mesures/effets-budgetaires. Re-runnable: a revision already seen is skipped unless --force.
 */
async function main(): Promise<void> {
  const options = parseMeasureSubtopicClassificationOptions(process.argv.slice(2));
  if (!process.env.MISTRAL_API_KEY) {
    throw new Error("MISTRAL_API_KEY doit être définie dans .env");
  }
  const seenRevisionIds = options.force ? [] : await getPreviouslyProposedBudgetEffectRevisionIds();
  const rows = await db.measure.findMany({
    where: {
      election: { slug: options.electionSlug },
      publicationStatus: "PUBLISHED",
      withdrawnAt: null,
      ...(options.candidateSlug
        ? { candidacy: { is: { politician: { is: { slug: options.candidateSlug } } } } }
        : {}),
      publishedRevisionId: {
        not: null,
        ...(seenRevisionIds.length > 0 ? { notIn: seenRevisionIds } : {}),
      },
      publishedRevision: {
        is: {
          OR: EURO_AMOUNT_PREFILTER_TERMS.map((term) => ({
            text: { contains: term, mode: "insensitive" as const },
          })),
          ...(options.force
            ? { NOT: { budgetEffect: { is: { status: "APPROVED" } } } }
            : { budgetEffect: { is: null } }),
        },
      },
    },
    select: { id: true, publishedRevisionId: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: options.limit,
  });

  console.log(`${rows.length} révisions à traiter${options.dryRun ? " en simulation" : ""}.`);
  let suggested = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of rows) {
    if (!row.publishedRevisionId) continue;
    try {
      const result = await proposeMeasureBudgetEffect(row.publishedRevisionId, {
        dryRun: options.dryRun,
        proposedBy: "cli",
      });
      if (result.outcome === "SUGGESTED") {
        suggested += 1;
        const { nature, amountEuros, period } = result.suggestion;
        console.log(`${row.id}: ${nature}, ${amountEuros ?? "sans montant"}, ${period}`);
      } else {
        skipped += 1;
        console.log(`${row.id}: ignorée (${result.outcome}).`);
      }
    } catch (error) {
      failed += 1;
      console.error(`${row.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.log(
    `${suggested} propositions, ${skipped} ignorées, ${failed} erreurs, ${getMistralTokensUsed()} tokens Mistral.`
  );
  if (failed > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
