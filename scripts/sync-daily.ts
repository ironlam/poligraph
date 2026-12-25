/**
 * Daily sync orchestrator
 *
 * Runs incremental syncs for votes (AN + Sénat) and legislation,
 * then downloads new exposés des motifs and generates AI summaries.
 *
 * Usage:
 *   npm run sync:daily              # Run all daily sync steps
 *   npm run sync:daily -- --dry-run # Preview without writing to DB
 *   npm run sync:daily -- --group=votes # Run the steps of one group only
 *
 * Designed to run 3x/day via GitHub Actions (6h, 12h, 20h Paris time), one job
 * per group (see .github/workflows/sync-daily.yml) so that a failing group no
 * longer fails the others.
 * Each step uses --today to only process new items from the current day.
 */

import "dotenv/config";
import { execSync } from "child_process";
import { appendFileSync } from "fs";
import { DEFERRED_EXIT_CODE } from "../src/lib/sync/exit-codes";
import { revalidateRemoteCache } from "./lib/revalidate-cache";
import { createScrutinWriteGate } from "./lib/scrutin-write-gate";
import { createPoliticiansPurgeGate } from "./lib/politicians-purge-gate";

const DRY_RUN = process.argv.includes("--dry-run");
const dryRunFlag = DRY_RUN ? " --dry-run" : "";

// Pause between retry attempts so a still-ongoing transient blip (e.g. a
// Supabase connection drop) has time to clear instead of the retry hitting it
// back-to-back.
const RETRY_BACKOFF_MS = 20 * 1000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// One GitHub Actions job per group. A gate and the purge it decides share a
// group: the scrutin gate keeps its marker in memory between the two steps.
const SYNC_GROUPS = [
  "votes",
  "votes-senat",
  "legislation",
  "press-import",
  "press-analysis",
  "factchecks",
  "scores",
  "purge",
] as const;
type SyncGroup = (typeof SYNC_GROUPS)[number];

function parseGroup(argv: string[]): SyncGroup | undefined {
  const value = argv.find((arg) => arg.startsWith("--group="))?.slice("--group=".length);
  if (value === undefined) return undefined;
  if (!(SYNC_GROUPS as readonly string[]).includes(value)) {
    console.error(`Groupe inconnu : « ${value} ». Groupes : ${SYNC_GROUPS.join(", ")}.`);
    process.exit(1);
  }
  return value as SyncGroup;
}

const GROUP = parseGroup(process.argv);

interface SyncStep {
  name: string;
  /** Several groups when a step also runs in a second-chance job (votes-senat). */
  group: SyncGroup | readonly SyncGroup[];
  command: string;
  run?: () => Promise<void>;
  /**
   * When true, a failure on this step is recorded but does not mark the whole
   * run as failed. Use sparingly — reserved for steps that depend on unreliable
   * third-party APIs (AN legislation endpoints) where transient outages would
   * otherwise page every cron.
   */
  allowFailure?: boolean;
  /**
   * Extra attempts after a failure (default 0). For blocking steps that hit
   * transient infra errors (Supabase dropping a connection mid-query, issue
   * #442) where a plain re-run succeeds.
   */
  retries?: number;
  /**
   * GitHub Actions output set to "true" when the step exits with DEFERRED_EXIT_CODE: its source
   * was out of reach from this runner and a later run catches up. The workflow reads it to try
   * again on another runner. Such an exit is never retried here: same runner, same answer.
   */
  deferredOutput?: string;
}

function inGroup(step: SyncStep, group: SyncGroup): boolean {
  return typeof step.group === "string" ? step.group === group : step.group.includes(group);
}

function isDeferredExit(err: unknown): boolean {
  return (err as { status?: unknown } | null)?.status === DEFERRED_EXIT_CODE;
}

const AN_RECENT_DAYS = 7;

const scrutinWriteGate = createScrutinWriteGate();
const politiciansPurgeGate = createPoliticiansPurgeGate();

const allSteps: SyncStep[] = [
  ...(!DRY_RUN
    ? [
        {
          name: "Repère des scrutins",
          group: ["votes", "votes-senat"] as const,
          command: "max(Scrutin.updatedAt)",
          run: () => scrutinWriteGate.capture(),
        },
      ]
    : []),
  {
    // A 7-day window, not today only: the AN open data publishes a day's votes one or
    // two days late, and a today-only run never sees them once they land.
    name: "Votes AN (7 derniers jours)",
    group: "votes",
    command: `npx tsx scripts/sync-scrutins-an.ts --since-days=${AN_RECENT_DAYS}${dryRunFlag}`,
  },
  {
    // The official group count of a scrutin is written by this mode only, never by the run above:
    // without it, every vote since the last manual backfill shows no count.
    name: "Votes AN : décomptes officiels des groupes (7 derniers jours)",
    group: "votes",
    command: `npx tsx scripts/sync-scrutins-an.ts --since-days=${AN_RECENT_DAYS} --official-groups-only${dryRunFlag}`,
  },
  {
    // Current session, cursor-based: picks up every scrutin published since the last
    // run, even one senat.fr posts a day late.
    name: "Votes Sénat (session en cours)",
    // votes-senat: second try on another runner, since senat.fr turns some runners away.
    group: ["votes", "votes-senat"] as const,
    command: `npx tsx scripts/sync-scrutins-senat.ts${dryRunFlag}`,
    deferredOutput: "senat_deferred",
  },
  ...(!DRY_RUN
    ? [
        {
          // "votes" is carried by most readers of the site: purging it when both syncs found
          // nothing new regenerated every profile and listing three times a day for no change.
          name: "Votes cache revalidation",
          group: ["votes", "votes-senat"] as const,
          command: "POST /api/cron/revalidate (votes), si un scrutin a été écrit",
          run: async () => {
            if (await scrutinWriteGate.scrutinsWritten()) {
              await revalidateRemoteCache(["votes"]);
            } else {
              console.log("Aucun scrutin écrit par les deux synchros : purge de votes ignorée.");
            }
          },
        },
      ]
    : []),
  {
    name: "Législation (active, 3j)",
    group: "legislation",
    command: `npx tsx scripts/sync-legislation.ts --active --since-days=3${dryRunFlag}`,
    allowFailure: true,
  },
  {
    name: "Exposés des motifs (limit 20)",
    group: "legislation",
    command: `npx tsx scripts/sync-legislation-content.ts --limit=20${dryRunFlag}`,
    allowFailure: true,
  },
  {
    name: "Résumés IA dossiers (limit 10)",
    group: "legislation",
    command: `npx tsx scripts/generate-summaries.ts --limit=10${dryRunFlag}`,
  },
  {
    name: "Résumés IA scrutins (limit 20)",
    group: "legislation",
    command: `npx tsx scripts/generate-scrutin-summaries.ts --limit=20${dryRunFlag}`,
  },
  {
    name: "Presse (RSS)",
    group: "press-import",
    command: `npx tsx scripts/sync-press.ts${dryRunFlag}`,
  },
  {
    // --force bypasses the 6h self-throttle in syncPressAnalysis. That guard
    // exists for an operator running the script by hand twice in a row; it
    // used to also arbitrate between schedulers, since the Inngest sync-daily
    // function ran this same step on the same 0 5,11,19 cron and shared its
    // syncMetadata row. Whichever fired first took the window and the other
    // returned in 2s having analyzed nothing, while still reporting success.
    // Cron drift (15 to 45 min here) decided the winner, so the skips
    // alternated: the backlog grew from 167 to 321 articles in 34h that way.
    // The Inngest step is removed (see src/inngest/functions/sync-daily.ts)
    // so this workflow is now the sole scheduler for press analysis: --force
    // is safe because there is no longer a second process to race against.
    name: "Analyse presse IA (limit 100)",
    group: "press-analysis",
    command: `npx tsx scripts/sync-press-analysis.ts --limit=100 --force${dryRunFlag}`,
  },
  // Judilibre step disabled 2026-05-15 (Option C).
  // The Cassation chambre criminelle corpus is structurally anonymized;
  // pipeline produced 0 affairs over 156 decisions. Re-enabling tracked
  // as Option D (enrichment for existing affairs) in follow-up issue.
  // {
  //   name: "Judilibre (limit 20)",
  //   command: `npx tsx scripts/sync-judilibre.ts --limit=20${dryRunFlag}`,
  // },
  {
    name: "Réconciliation affaires",
    group: "press-analysis",
    command: `npx tsx scripts/reconcile-affairs.ts --auto-merge${dryRunFlag}`,
  },
  {
    name: "Fact-checks (Google API)",
    group: "factchecks",
    command: `npx tsx scripts/sync-factchecks.ts --limit=50${dryRunFlag}`,
  },
  {
    // Drafts only: an admin copies the newsroom's verdict on /admin/factchecks/verdicts before
    // anything is published. Runs after the API step, so its report of the last item received
    // per newsroom covers both ways in. Here on GitHub Actions only, like the two steps below.
    // Non-blocking: the feeds are third-party sites.
    name: "Fact-checks (flux RSS des rédactions)",
    group: "factchecks",
    command: `npx tsx scripts/sync-factcheck-feeds.ts${dryRunFlag}`,
    allowFailure: true,
  },
  {
    name: "Classification thématique (limit 30)",
    group: "factchecks",
    command: `npx tsx scripts/classify-themes.ts --limit=30${dryRunFlag}`,
  },
  {
    name: "Embeddings fact-checks (delta)",
    group: "factchecks",
    command: `npx tsx scripts/index-embeddings.ts --type=FACTCHECK --limit=200`,
  },
  {
    // Drafts only, published by a person in /admin/territoires/rapports-crc; no cache to purge.
    // Here on GitHub Actions only, never in the Inngest copy of the daily sync, which runs on
    // Vercel functions. Non-blocking: ccomptes.fr is a third-party site.
    name: "Rapports des chambres régionales des comptes",
    group: "factchecks",
    command: `npx tsx scripts/sync-rapports-crc.ts${DRY_RUN ? "" : " --write"}`,
    allowFailure: true,
  },
  {
    // Drafts only, published by a person in /admin/territoires/veille; no cache to purge.
    // Same place as the audit chambers' reports and for the same reason. Non-blocking: the
    // open-data portals are third-party sites.
    name: "Séances des conseils (portails de données ouvertes)",
    group: "factchecks",
    command: `npx tsx scripts/sync-seances-portails.ts${DRY_RUN ? "" : " --write"}`,
    allowFailure: true,
  },
  {
    name: "Embeddings presse (delta)",
    group: "factchecks",
    command: `npx tsx scripts/index-embeddings.ts --type=PRESS_ARTICLE --limit=200`,
  },
  {
    name: "Prominence scores",
    group: "scores",
    command: `npx tsx scripts/recalculate-prominence.ts${dryRunFlag}`,
  },
  {
    name: "Publication status",
    group: "scores",
    command: `npx tsx scripts/assign-publication-status.ts${dryRunFlag}`,
  },
  {
    name: "Compute participation stats",
    group: "scores",
    command: `npx tsx scripts/compute-stats.ts${dryRunFlag}`,
    // Blocking step recurrently killed by transient Supabase connection drops
    // (#442). One retry (6587772) was not enough on 2026-07-16: both back-to-back
    // attempts hit the same ongoing drop. Two retries + the RETRY_BACKOFF_MS pause
    // between attempts give the blip time to clear.
    retries: 2,
  },
  {
    // Pre-computes the presidential probity count so /statistiques stops running an EXISTS over the
    // 1.2M-row Candidacy table on the request path (POLIGRAPH-1H). Non-blocking: the page falls
    // back to computing it live, so a failure here costs speed, never accuracy.
    name: "Snapshots présidentielle",
    group: "scores",
    command: `npx tsx scripts/compute-presidential-snapshots.ts${dryRunFlag}`,
    allowFailure: true,
  },
  {
    name: "IndexNow",
    group: "scores",
    command: `npx tsx scripts/submit-indexnow.ts`,
  },
  {
    // Non-blocking: emails a catch-up nudge when press articles pile up
    // unanalyzed (dry credits, upstream slowness, volume). The manual
    // /analyse-presse skill drains the backlog without spending API credits.
    name: "Notification backlog presse",
    group: "press-analysis",
    command: `npx tsx scripts/notify-press-backlog.ts${dryRunFlag}`,
    allowFailure: true,
  },
  ...(!DRY_RUN
    ? [
        {
          // Scoped tags only — never use { all: true }.
          // Votes are invalidated immediately after both vote syncs, before the longer steps
          // below can time out the workflow. Adding "elections" here would purge caches that the
          // daily sync did NOT update.
          // "dossiers", "stats", "factchecks" and "press" are purged on every run: the steps
          // above write to each of them, and few readers carry them. "factchecks" is there because
          // the Google API step imports fact-checks on every run and the listing holds its cache
          // for 24h. "press" keeps the press listing and the press block of the presidential hub
          // in step with the RSS import.
          // "politicians" is carried by every commune, department and region page, the listings
          // and the homepage: it is purged only when politicians or mandates changed since the
          // last purge, and once a day whatever happened (scripts/lib/politicians-purge-gate.ts).
          name: "Cache revalidation",
          group: "purge" as const,
          command:
            "POST /api/cron/revalidate (dossiers, stats, factchecks, press, et politicians au besoin)",
          run: async () => {
            const politicians = await politiciansPurgeGate.decide();
            console.log(
              `Purge de politicians : ${politicians.purge ? "oui" : "non"} (${politicians.reason}).`
            );
            await revalidateRemoteCache([
              "dossiers",
              "stats",
              "factchecks",
              "press",
              ...(politicians.purge ? ["politicians"] : []),
            ]);
            if (politicians.purge) await politiciansPurgeGate.recordPurge();
          },
        },
      ]
    : []),
];

// Without a group (local run), a step listed in several groups still runs once.
const steps = GROUP ? allSteps.filter((step) => inGroup(step, GROUP)) : allSteps;

async function main() {
  const startTime = Date.now();
  const today = new Date().toISOString().split("T")[0];

  console.log("=".repeat(60));
  console.log(`Daily Sync — ${today}`);
  console.log(`Mode: ${DRY_RUN ? "DRY RUN" : "LIVE"}`);
  console.log(`Groupe: ${GROUP ?? "tous"}`);
  console.log("=".repeat(60));
  console.log("");

  const results: {
    name: string;
    success: boolean;
    duration: number;
    error?: string;
    allowFailure: boolean;
    deferred: boolean;
  }[] = [];

  for (const step of steps) {
    const stepStart = Date.now();
    console.log(`\n${"─".repeat(50)}`);
    console.log(`▶ ${step.name}${step.allowFailure ? " (non-blocking)" : ""}`);
    console.log(`  ${step.command}`);
    console.log("─".repeat(50));

    const maxAttempts = 1 + (step.retries ?? 0);
    // Only retry fast failures (transient blips like a dropped DB connection).
    // A slow failure (hang killed by the 10 min timeout) would just burn
    // another 10 min of the 30 min job budget on the same non-transient cause.
    const retryIfFailedUnderMs = 5 * 60 * 1000;
    let lastError: string | undefined;
    let success = false;
    let deferred = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (attempt > 1) {
        console.log(`\n↻ ${step.name}: retry ${attempt - 1}/${maxAttempts - 1}`);
      }
      const attemptStart = Date.now();
      try {
        if (step.run) {
          await step.run();
        } else {
          execSync(step.command, {
            stdio: "inherit",
            env: { ...process.env },
            timeout: 10 * 60 * 1000, // 10 minutes max per step
          });
        }
        success = true;
        break;
      } catch (err) {
        if (isDeferredExit(err)) {
          deferred = true;
          break;
        }
        const attemptDuration = Date.now() - attemptStart;
        lastError = err instanceof Error ? err.message : String(err);
        console.error(`\n✗ ${step.name} attempt ${attempt}/${maxAttempts} failed: ${lastError}`);
        if (attempt < maxAttempts && attemptDuration >= retryIfFailedUnderMs) {
          console.error(
            `  skipping retry: attempt ran ${(attemptDuration / 1000).toFixed(0)}s (not a transient blip)`
          );
          break;
        }
        if (attempt < maxAttempts) {
          console.error(`  ↻ backing off ${(RETRY_BACKOFF_MS / 1000).toFixed(0)}s before retry`);
          await sleep(RETRY_BACKOFF_MS);
        }
      }
    }

    const duration = (Date.now() - stepStart) / 1000;
    if (deferred) {
      results.push({
        name: step.name,
        success: false,
        duration,
        allowFailure: true,
        deferred: true,
      });
      console.warn(`\n↷ ${step.name} reporté : source injoignable depuis ce runner`);
      if (process.env.GITHUB_ACTIONS) {
        console.log(`::warning title=${step.name}::Source injoignable depuis ce runner, reporté`);
      }
      if (step.deferredOutput && process.env.GITHUB_OUTPUT) {
        appendFileSync(process.env.GITHUB_OUTPUT, `${step.deferredOutput}=true\n`);
      }
    } else if (success) {
      results.push({
        name: step.name,
        success: true,
        duration,
        allowFailure: step.allowFailure === true,
        deferred: false,
      });
      console.log(`\n✓ ${step.name} completed in ${duration.toFixed(1)}s`);
    } else {
      results.push({
        name: step.name,
        success: false,
        duration,
        error: lastError,
        allowFailure: step.allowFailure === true,
        deferred: false,
      });
      const icon = step.allowFailure ? "⚠" : "✗";
      const suffix = step.allowFailure ? " (non-blocking)" : "";
      console.error(
        `\n${icon} ${step.name} failed after ${duration.toFixed(1)}s${suffix}: ${lastError}`
      );
      // Continue to next step even on failure
    }
  }

  // Summary
  const totalDuration = (Date.now() - startTime) / 1000;
  const succeeded = results.filter((r) => r.success).length;
  const hardFailed = results.filter((r) => !r.success && !r.allowFailure).length;
  const softFailed = results.filter((r) => !r.success && r.allowFailure && !r.deferred).length;
  const deferredCount = results.filter((r) => r.deferred).length;

  console.log("\n" + "=".repeat(60));
  console.log("Daily Sync Summary");
  console.log("=".repeat(60));
  console.log(`Total duration: ${totalDuration.toFixed(1)}s`);
  console.log(
    `Steps: ${succeeded} succeeded, ${hardFailed} failed, ${softFailed} non-blocking failures, ${deferredCount} deferred\n`
  );

  for (const r of results) {
    const icon = r.success ? "✓" : r.deferred ? "↷" : r.allowFailure ? "⚠" : "✗";
    const time = `${r.duration.toFixed(1)}s`;
    const suffix = r.error ? ` — ${r.error}` : "";
    console.log(`  ${icon} ${r.name} (${time})${suffix}`);
  }

  console.log("");

  if (hardFailed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
