import { env } from "@/config/env/server";
import { inngest } from "../client";
import { POLICY_TITLE_CRON } from "@/config/policy-titles";
import { syncMetadata } from "@/lib/sync/sync-metadata";
import { revalidateTags } from "@/lib/cache";
import { scrutinAnalysisTag } from "@/lib/cache-tags";
import { isIngestionAnomaly } from "@/lib/monitoring/amendment-link-freshness";
import { linkableUnlinkedVoteWhere } from "@/lib/monitoring/amendment-link-query";
import { runVoteSyncWithCacheInvalidation } from "../vote-cache";
import { PROFILE_RECONCILE_ACTIVE_EVENT } from "@/lib/politicians/profile-snapshot/events";

interface DailyStep {
  name: string;
  run: () => Promise<unknown>;
}

// Vercel kills the function at 300s without context. Race each step against a
// shorter internal timeout so we record WHICH step hung instead of an opaque
// "Vercel Runtime Timeout".
const STEP_TIMEOUT_MS = 270_000;

function runWithTimeout<T>(name: string, fn: () => Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`step "${name}" timed out after ${ms}ms`)), ms);
  });
  return Promise.race([fn(), timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

// Steps the GitHub Actions daily sync (scripts/sync-daily.ts) already runs on the same schedule
// are deliberately absent: legislation and its content, dossier and scrutin summaries, affair
// reconciliation, fact-checks, theme classification, fact-check and press embeddings,
// prominence, publication status and IndexNow. Running them here as well paid twice for the same
// work, model calls included, inside a lambda that also serves page requests. What they write
// reaches the pages through the purge at the end of that script, not through this function.
// The two vote syncs stay: this function purges "votes" itself, and the steps below read the
// scrutins they import. The press RSS import stays too, see its step.
// src/inngest/functions/__tests__/sync-daily.test.ts fails if one of the others comes back.
const DAILY_STEPS: DailyStep[] = [
  {
    name: "scrutins-an",
    run: async () => {
      const { syncScrutinsAN } = await import("@/services/sync/scrutins-an");
      // 7-day window: the AN publishes a day's votes one or two days late.
      return runVoteSyncWithCacheInvalidation(() =>
        syncScrutinsAN(undefined, false, false, false, false, 7)
      );
    },
  },
  {
    // The official group count of a scrutin is written by this mode only, never by the
    // run above: without it, every vote since the last manual backfill shows no count.
    name: "scrutins-an-official-groups",
    run: async () => {
      const { syncScrutinsAN } = await import("@/services/sync/scrutins-an");
      return runVoteSyncWithCacheInvalidation(() =>
        syncScrutinsAN(undefined, false, false, false, true, 7)
      );
    },
  },
  {
    name: "scrutins-senat",
    run: async () => {
      const { syncScrutinsSenat, currentSenateSession } =
        await import("@/services/sync/scrutins-senat");
      return runVoteSyncWithCacheInvalidation(() =>
        syncScrutinsSenat(currentSenateSession(), false, false)
      );
    },
  },
  {
    name: "reconcile-scrutin-dossier",
    run: async () => {
      const { reconcileScrutinDossier } = await import("@/services/sync/reconcile-scrutin-dossier");
      const { repairScrutinDossier } =
        await import("@/services/sync/reconcile-scrutin-dossier/remediate");
      const repairRunId = `daily-${new Date().toISOString().slice(0, 10)}`;
      const result = await reconcileScrutinDossier({
        applyClears: false,
        repairRunId,
      });
      const repairs: Record<string, number> = {};
      for (const t of result.appliedTransitions) {
        try {
          const r = await repairScrutinDossier(t, repairRunId);
          repairs[r.repairStatus] = (repairs[r.repairStatus] ?? 0) + 1;
        } catch (err) {
          repairs.THREW = (repairs.THREW ?? 0) + 1;
          console.error(`[sync-daily] repair threw for ${t.externalId}: ${String(err)}`);
        }
      }
      const byAction: Record<string, number> = {};
      for (const t of result.appliedTransitions) byAction[t.action] = (byAction[t.action] ?? 0) + 1;
      return {
        evaluated: result.evaluatedCount,
        applied: result.appliedTransitions.length,
        byAction,
        repairs,
      };
    },
  },
  // Policy-title pipeline: import new amendments → link them to scrutins →
  // generate simplified titles → auto-approve the settled HIGH-confidence ones.
  // Each step is bounded/idempotent. Auto-approve only touches DRAFT rows ≥24h
  // old, via the shared guard; new titles surface on the public ISR pages.
  {
    name: "amendments-an",
    run: async () => {
      const { syncAmendmentsAN } = await import("@/services/sync/amendments-an");
      const stats = await syncAmendmentsAN({
        mode: "incremental",
        force: false,
        safetyCap: POLICY_TITLE_CRON.amendmentsSafetyCap,
      });

      // In-sync anomaly guard: a 304/unchanged feed or any ingested row is
      // normal, but a fully-processed feed that ingests nothing while linkable
      // recent votes remain unlinked means the pipeline is failing silently.
      const { db } = await import("@/lib/db");
      // Same shared where-fragment as the freshness monitor and the backfill
      // loop: confirmed-unresolvable votes are excluded from the blocking count.
      const recentLinkableUnlinked = await db.scrutin.count({
        where: linkableUnlinkedVoteWhere({
          legislature: 17,
          chamber: "AN",
          votingDate: { gte: new Date(Date.now() - 14 * 24 * 3_600_000) },
        }),
      });
      const anomaly = isIngestionAnomaly({
        notModified: stats.notModified ?? false,
        created: stats.amendmentsCreated,
        updated: stats.amendmentsUpdated,
        recentLinkableUnlinked,
      });
      if (anomaly) {
        console.warn(
          "[sync-daily] amendments-an ANOMALY: feed processed but nothing ingested while linkable recent votes remain unlinked",
          { seen: stats.amendmentsSeen, recentLinkableUnlinked }
        );
      }

      await syncMetadata.markCompleted("policy-titles:amendments", {
        itemCount: stats.amendmentsCreated,
        durationS: stats.durationMs / 1000,
        extra: {
          dossiersInspected: stats.dossiersInspected,
          dossiersChanged: stats.dossiersChanged,
          seen: stats.amendmentsSeen,
          created: stats.amendmentsCreated,
          updated: stats.amendmentsUpdated,
          skipped: stats.amendmentsSkipped,
          writeMs: stats.writeMs,
          resolveMs: stats.resolveMs,
          peakRssMb: stats.peakRssMb,
          anomaly,
        },
      });
      console.info("[sync-daily] amendments-an", stats);
      return stats;
    },
  },
  {
    name: "link-scrutins-amendments",
    run: async () => {
      const { linkScrutinsToAmendments } =
        await import("@/services/sync/link-scrutins-to-amendments");
      const stats = await linkScrutinsToAmendments({
        legislature: 17,
        limit: POLICY_TITLE_CRON.linkLimit,
      });
      await syncMetadata.markCompleted("policy-titles:link", {
        itemCount: stats.linksCreated,
        durationS: stats.durationMs / 1000,
        extra: {
          scanned: stats.scrutinsScanned,
          linked: stats.scrutinsLinked,
          linksCreated: stats.linksCreated,
        },
      });
      console.info("[sync-daily] link-scrutins-amendments", stats);
      return stats;
    },
  },
  {
    name: "dossier-repoint-regen",
    run: async () => {
      const {
        requeueLinklessTitlesWithLinks,
        reclaimAbandonedRegen,
        drainDossierRepointRegen,
        DAILY_DOSSIER_REGEN_LIMIT,
      } = await import("@/services/sync/reconcile-scrutin-dossier/remediate");
      const requeued = await requeueLinklessTitlesWithLinks();
      const reclaimed = await reclaimAbandonedRegen();
      const drained = await drainDossierRepointRegen({ limit: DAILY_DOSSIER_REGEN_LIMIT });
      return { requeued, reclaimed, ...drained };
    },
  },
  {
    name: "generate-policy-titles",
    run: async () => {
      if (!env.MISTRAL_API_KEY) return { skipped: "no MISTRAL_API_KEY" };
      const { generateScrutinPolicyTitles } =
        await import("@/services/sync/generate-scrutin-policy-titles");
      const stats = await generateScrutinPolicyTitles({ limit: POLICY_TITLE_CRON.generateLimit });
      await syncMetadata.markCompleted("policy-titles:generate", {
        itemCount: stats.generated,
        durationS: stats.durationMs / 1000,
        extra: {
          processed: stats.processed,
          generated: stats.generated,
          fallbacks: stats.fallbacks,
          errors: stats.errors.length,
          ...(stats.aborted ? { aborted: stats.aborted } : {}),
        },
      });
      console.info("[sync-daily] generate-policy-titles", stats);
      // Thrown after the run is recorded: the step then shows as failed instead of passing for
      // a quiet run that had nothing to generate.
      if (stats.aborted) {
        throw new Error(
          `generate-policy-titles arrêté : ${stats.fallbacks} sorties de modèle inutilisables d'affilée`
        );
      }
      return stats;
    },
  },
  {
    name: "approve-policy-titles",
    run: async () => {
      const { autoApproveBatchEligible } = await import("@/services/scrutin-policy-title/approval");
      const stats = await autoApproveBatchEligible({
        limit: POLICY_TITLE_CRON.approveLimit,
        minAgeHours: POLICY_TITLE_CRON.approveMinAgeHours,
      });
      await syncMetadata.markCompleted("policy-titles:approve", {
        itemCount: stats.approved,
        durationS: stats.durationMs / 1000,
        extra: {
          scanned: stats.scanned,
          approved: stats.approved,
          skipped: stats.skipped,
          byReason: stats.byReason,
        },
      });
      if (stats.approved > 0) revalidateTags(["votes"], "max");
      console.info("[sync-daily] approve-policy-titles", stats);
      return stats;
    },
  },
  {
    // Kept here although the workflow imports the press too: this function starts on time, while
    // the workflow has been starting 4 to 7 hours late, and the morning import feeds the affair watch.
    name: "press-rss",
    run: async () => {
      const { syncPress } = await import("@/services/sync/press");
      return syncPress();
    },
  },
  // press-analysis step removed here (#765). It ran on the same 0 5,11,19 cron
  // as the "Analyse presse IA" step in scripts/sync-daily.ts, sharing the
  // 6h-throttle syncMetadata row that was supposed to gate it. That throttle
  // isn't an atomic per-article claim, so when both schedulers fired close
  // together they could both list the same unanalyzed articles before either
  // marked them, paying for duplicate AI analyses and duplicate resolver
  // decisions. scripts/sync-daily.ts is now the sole scheduler for press
  // analysis and forces every run (no more throttle to race over).
  // No Judilibre step here, and none may be added (#337). Searching the corpus by
  // name produced 0 affairs over 156 decisions, because it is pseudonymised. The
  // replacement starts from a known reference and writes onto a CourtDecision, never
  // onto an Affair, and it is triggered by hand rather than scheduled.
  {
    name: "compute-importance-scores",
    run: async () => {
      const { computeImportanceScores } = await import("@/services/sync/scrutin-importance");
      return computeImportanceScores();
    },
  },
  {
    name: "compute-group-positions",
    run: async () => {
      const { computeGroupPositions } = await import("@/services/sync/compute-group-positions");
      const since = new Date();
      since.setDate(since.getDate() - 7);
      return computeGroupPositions({ since });
    },
  },
  {
    name: "sync-debate-transcripts",
    run: async () => {
      const { syncDebateTranscripts } = await import("@/services/sync/debate-transcripts");
      const result = await syncDebateTranscripts();
      if (result.errors.length) throw new Error(result.errors.join("; "));
      // Transcripts have no public reader. A refreshed one deletes the analyses built on it, and
      // those analyses only reach the scrutin page, so the purge stays on that narrow tag.
      if (result.refreshed) revalidateTags(["scrutin-analysis"], "max");
      return result;
    },
  },
  {
    name: "generate-citizen-impacts",
    run: async () => {
      if (!env.MISTRAL_API_KEY) return { skipped: "no MISTRAL_API_KEY" };
      const { generateScrutinCitizenImpacts } =
        await import("@/services/sync/generate-scrutin-citizen-impacts");
      return generateScrutinCitizenImpacts({ limit: 30 });
    },
  },
  {
    name: "generate-scrutin-analysis",
    run: async () => {
      if (!env.MISTRAL_API_KEY) return { skipped: "no MISTRAL_API_KEY" };
      const { generateScrutinAnalysis } = await import("@/services/sync/scrutin-analysis");
      const result = await generateScrutinAnalysis({ limit: 5 });
      if (result.generatedScrutinIds.length > 0)
        revalidateTags(result.generatedScrutinIds.map(scrutinAnalysisTag), "max");
      return result;
    },
  },
  {
    name: "compute-group-stats",
    run: async () => {
      const { computeGroupStats } = await import("@/services/sync/compute-group-stats");
      return computeGroupStats();
    },
  },
  {
    name: "embeddings-affairs",
    run: async () => {
      const { indexAllOfType } = await import("@/services/embeddings");
      return indexAllOfType("AFFAIR", { deltaOnly: true });
    },
  },
  {
    name: "opensanctions-incremental",
    run: async () => {
      if (!env.OPENSANCTIONS_API_KEY) return { skipped: "no API key" };
      const { syncOpenSanctionsIncremental } = await import("@/services/sync/opensanctions");
      return syncOpenSanctionsIncremental({ limit: 100 });
    },
  },
  // computeStats() is deliberately absent. The GitHub Actions daily sync runs it on the same
  // schedule through scripts/compute-stats.ts, with two retries and a backoff for the transient
  // Supabase drops of #442, so running it here only duplicated the work. Its first step is the
  // heaviest query in the codebase, averaging 54 s, and it held one of the two pool slots of a
  // lambda that also serves page requests. src/__tests__/architecture/compute-stats-single-owner.test.ts
  // fails if it comes back, or if the workflow stops running it.
  {
    name: "purge-search-log",
    run: async () => {
      const { purgeSearchQueryLog } = await import("@/services/sync/purge-search-log");
      return purgeSearchQueryLog();
    },
  },
  {
    name: "compute-municipales-snapshots",
    run: async () => {
      const { computeMunicipalesSnapshots } =
        await import("@/services/sync/compute-municipales-snapshots");
      return computeMunicipalesSnapshots();
    },
  },
];

export const syncDaily = inngest.createFunction(
  {
    id: "sync-daily",
    retries: 0,
    concurrency: { limit: 1 },
  },
  [{ cron: "0 5,11,19 * * *" }, { event: "sync/daily" }],
  async ({ step }) => {
    const results: Array<{
      name: string;
      success: boolean;
      error?: string;
    }> = [];

    for (const s of DAILY_STEPS) {
      const result = await step.run(s.name, async () => {
        try {
          await runWithTimeout(s.name, s.run, STEP_TIMEOUT_MS);
          return { success: true as const };
        } catch (err) {
          // Don't throw — continue to next step
          return {
            success: false as const,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      });

      results.push({ name: s.name, ...result });
    }

    // The steps above write profile data (votes) without targeting a politician: one reconcile
    // pass catches up the profiles a vote can change.
    await step.sendEvent("profile-reconcile", {
      name: PROFILE_RECONCILE_ACTIVE_EVENT,
      data: { reason: "sync-daily" },
    });

    const failed = results.filter((r) => !r.success);
    return {
      total: results.length,
      succeeded: results.length - failed.length,
      failed: failed.length,
      failures: failed.map((f) => f.name),
    };
  }
);
