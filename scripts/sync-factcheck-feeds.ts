/**
 * CLI script: second way in for fact-checks, from the RSS feeds of verification desks.
 *
 * Stores as drafts the articles naming a published politician. The statement and the verdict
 * are copied by an admin on /admin/factchecks/verdicts before anything is published.
 * Ends with the "last item received" report per allowed newsroom, API and feeds together.
 *
 * Usage:
 *   npm run sync:factcheck-feeds                # Read the feeds, create the drafts
 *   npm run sync:factcheck-feeds -- --dry-run   # Count what would be created, write nothing
 *   npm run sync:factcheck-feeds -- --stats     # Only the report per newsroom
 */

import "dotenv/config";
import { createCLI, type SyncHandler, type SyncResult } from "../src/lib/sync";
import { syncFactcheckFeeds } from "../src/services/sync/factcheck-feeds";
import { getPipelineSourceFreshness } from "../src/lib/factchecks/source-freshness";
import { FACTCHECK_FEEDS, FACTCHECK_SOURCE_SILENCE_DAYS } from "../src/config/factcheck-feeds";

function day(iso: string | Date | null): string {
  if (iso === null) return "jamais";
  return new Date(iso).toISOString().slice(0, 10);
}

/**
 * One line per allowed newsroom, then one warning naming those that sent nothing for more than
 * FACTCHECK_SOURCE_SILENCE_DAYS. The "::warning" prefix makes GitHub Actions show the line as an
 * annotation on the run's summary, without opening the log; elsewhere it is a plain line.
 */
async function reportSourceFreshness(): Promise<void> {
  const lines = await getPipelineSourceFreshness();

  console.log("\nDernier élément reçu par rédaction autorisée (date de publication) :");
  for (const line of lines) {
    const notes: string[] = [`${line.count} en base`];
    if (line.hasFeed) notes.push("flux RSS suivi");
    if (line.pendingVerdicts > 0) notes.push(`${line.pendingVerdicts} verdict(s) à saisir`);
    if (line.silent) notes.push("SILENCIEUSE");
    console.log(
      `  ${line.source.padEnd(20)} ${day(line.lastItemAt).padEnd(11)} ${notes.join(", ")}`
    );
  }

  const silent = lines.filter((line) => line.silent);
  if (silent.length === 0) return;
  const message = `Rédactions autorisées sans rien reçu depuis plus de ${FACTCHECK_SOURCE_SILENCE_DAYS} jours : ${silent
    .map((line) => `${line.source} (${day(line.lastItemAt)})`)
    .join(", ")}.`;
  console.log(`::warning title=Fact-checks::${message}`);
}

const handler: SyncHandler = {
  name: "Poligraph - Fact-checks par flux RSS",
  description: "Lit les flux des cellules de vérification et crée des brouillons à valider",

  showHelp() {
    console.log(`
Fact-checks par flux RSS

Seconde voie d'entrée, pour les rédactions dont les articles n'arrivent pas par l'API Google
(pas de balisage ClaimReview). Flux lus :
${FACTCHECK_FEEDS.map((feed) => `  ${feed.source} (${feed.desk})`).join("\n")}

Chaque article qui nomme un élu publié devient un brouillon sans verdict. La déclaration et le
verdict de la rédaction sont recopiés dans /admin/factchecks/verdicts avant publication.
    `);
  },

  async showStats() {
    await reportSourceFreshness();
  },

  async sync(options): Promise<SyncResult> {
    const { dryRun = false } = options as { dryRun?: boolean };
    const result = await syncFactcheckFeeds({ dryRun });

    console.log("\nPar flux :");
    for (const feed of result.feeds) {
      if (feed.error) {
        console.log(`  ${feed.source} (${feed.desk}) : flux illisible`);
        continue;
      }
      console.log(
        `  ${feed.source} (${feed.desk}) : ${feed.itemsRead} lus, ${feed.outOfDesk} hors rubrique, ` +
          `${feed.noPolitician} sans élu nommé, ${feed.knownUrl + feed.knownTitle} déjà en base, ` +
          `${feed.draftsCreated} brouillon(s) créé(s), dernier article du ${day(feed.latestItemAt)}`
      );
    }

    await reportSourceFreshness();

    const sum = (pick: (feed: (typeof result.feeds)[number]) => number) =>
      result.feeds.reduce((total, feed) => total + pick(feed), 0);

    return {
      success: result.errors.length === 0,
      duration: 0,
      stats: {
        feedsRead: result.feeds.filter((feed) => !feed.error).length,
        itemsRead: sum((feed) => feed.itemsRead),
        outOfDesk: sum((feed) => feed.outOfDesk),
        noPolitician: sum((feed) => feed.noPolitician),
        knownUrl: sum((feed) => feed.knownUrl),
        knownTitle: sum((feed) => feed.knownTitle),
        draftsCreated: result.draftsCreated,
        mentionsCreated: sum((feed) => feed.mentionsCreated),
      },
      errors: result.errors,
    };
  },
};

createCLI(handler);
