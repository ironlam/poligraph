/**
 * Orchestration service for generating AI citizen impact explanations for scrutins.
 *
 * Data contract: the voted measure described in "Ce qui était proposé" must come
 * from the OFFICIAL amendment substance (`resolveSubstanceSources`, the same
 * resolver the policy-title pipeline uses), NOT from the broad dossier summary.
 * A coherence guard rejects any generated impact whose vocabulary does not
 * overlap the official reference (the scrutin-2084 import-ban failure mode).
 * An amendment vote without amendment-level substance is not generated at all
 * (amendment-vote-guard.ts): the model would otherwise describe the whole bill.
 */

import { db } from "@/lib/db";
import { generateCitizenImpact, type CitizenImpactInput } from "@/services/scrutin-citizen-impact";
import { assessCoherence, type CoherenceVerdict } from "@/services/scrutin-substance/coherence";
import { resolveSubstanceSources } from "@/services/scrutin-policy-title/substance-resolver";
import { findUngroundedNames } from "@/services/scrutin-substance/grounding";
import {
  buildProcedureFact,
  findDecisionCodeForVote,
  findProceduralOverclaims,
} from "@/services/scrutin-substance/procedure-claims";
import { classifyVoteScope } from "@/lib/scrutin-scope";
import { resolveDebateContextForScrutin } from "@/services/scrutin-substance/debate-context-resolver";
import type { SubstanceDepth } from "@/services/scrutin-policy-title/types";
import { fetchScrutinContext } from "@/services/scrutin-context-fetcher";
import {
  AMENDMENT_VOTE_LINKED_OR_OTHER_WHERE,
  canDescribeVotedMeasure,
  isAmendmentVote,
} from "@/services/scrutin-substance/amendment-vote-guard";
import { AI_RATE_LIMIT_MS, AI_429_BACKOFF_MS } from "@/config/rate-limits";
import { NOT_MOTION_DE_CENSURE_WHERE } from "@/lib/votes/motions-de-censure";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("generate-scrutin-citizen-impacts");

export type CitizenImpactOutcome =
  | "generated"
  | "low_confidence"
  | "incoherent"
  | "ungrounded"
  | "overclaim"
  | "no_substance"
  | "missing"
  | "error";

/** What happened to one scrutin, for the review of a run. */
export interface CitizenImpactOutcomeRow {
  id: string;
  slug: string | null;
  title: string | null;
  outcome: CitizenImpactOutcome;
  /** Why it was refused (coverage, unknown names, error message). */
  detail?: string;
  /** The text the model produced, kept for a generated or a refused one. */
  text?: string;
}

export interface ScrutinCitizenImpactsResult {
  processed: number;
  generated: number;
  skipped: number;
  skippedIncoherent: number;
  /** Texts citing a proper name found in none of the sources given to the model. */
  skippedUngrounded: number;
  /** Texts claiming a sequel, a promulgation or a wrong scope that no source states. */
  skippedOverclaim: number;
  /** Amendment votes not generated: no amendment-level official text. */
  skippedNoSubstance: number;
  contextHits: number;
  errors: string[];
  /** One row per scrutin handled, in processing order. */
  outcomes: CitizenImpactOutcomeRow[];
  /** True when `timeBudgetMs` ran out before every scrutin was handled. */
  stoppedEarly: boolean;
}

export interface PreparedCitizenImpact {
  scrutinId: string;
  slug: string | null;
  title: string;
  hasLinkedAmendment: boolean;
  isAmendmentVote: boolean;
  /** False for an amendment vote whose own text is not resolved: do not generate. */
  canDescribeMeasure: boolean;
  substanceDepth: SubstanceDepth | null;
  policyTitle: { policyTitle: string | null; policySubtitle: string | null } | null;
  contextHit: boolean;
  input: CitizenImpactInput;
}

/**
 * Builds the EXACT generator input for one scrutin: resolves the official
 * amendment substance, fetches dossier context, and assembles links. Shared by
 * the batch loop and the debug script so the model always sees the same input.
 * Returns null when the scrutin does not exist.
 */
export async function prepareCitizenImpactInput(
  scrutinId: string,
  opts?: { skipScrape?: boolean }
): Promise<PreparedCitizenImpact | null> {
  const skipScrape = opts?.skipScrape ?? true;

  const scrutin = await db.scrutin.findUnique({
    where: { id: scrutinId },
    select: {
      id: true,
      slug: true,
      title: true,
      summary: true,
      theme: true,
      result: true,
      votesFor: true,
      votesAgainst: true,
      votesAbstain: true,
      chamber: true,
      votingDate: true,
      sourceUrl: true,
      dossierLegislatifId: true,
      externalId: true,
      dossierLegislatif: { select: { status: true, timeline: true } },
      type: true,
      policyTitle: { select: { policyTitle: true, policySubtitle: true } },
      amendmentLinks: { select: { amendmentId: true } },
    },
  });

  if (!scrutin) return null;

  // OFFICIAL substance — the only measure-bearing source when present.
  const resolvedAll = await resolveSubstanceSources(scrutinId);

  // Un vote sur une partie du texte n'a que l'exposé des motifs du dossier entier comme
  // source : le modèle le prenait pour le contenu du vote et listait les mesures de tout
  // le texte, malgré la consigne. Il ne les reçoit donc pas.
  const isPartVote = classifyVoteScope(scrutin.title) === "PART";
  const resolved = isPartVote ? { ...resolvedAll, blocks: [], substanceDepth: null } : resolvedAll;

  const context = await fetchScrutinContext(scrutin.title, scrutin.sourceUrl, db, {
    skipScrape,
    dossierLegislatifId: scrutin.dossierLegislatifId,
  });
  const contextHit = Boolean(context.dossierTitle || context.sourcePageText);

  // Debate passage on this very amendment, only when the match is explicit.
  const debate = await resolveDebateContextForScrutin(scrutinId);
  // Only an unambiguous, corroborated match: the lexical guard cannot check provenance.
  const debateExcerpt = debate.usableForGeneration && debate.reinforced ? debate.context : null;

  const links: CitizenImpactInput["links"] = {
    dossierUrl: null,
    dossierLabel: null,
    relatedVotes: [],
    politicians: [],
  };

  if (context.dossierSlug) {
    links.dossierUrl = `/parlement/dossiers/${context.dossierSlug}`;
    links.dossierLabel = context.dossierTitle ?? "Dossier législatif";
  }

  if (scrutin.dossierLegislatifId) {
    const relatedScrutins = await db.scrutin.findMany({
      where: {
        dossierLegislatifId: scrutin.dossierLegislatifId,
        id: { not: scrutin.id },
        slug: { not: null },
      },
      select: { slug: true, title: true },
      orderBy: { votingDate: "desc" },
      take: 3,
    });
    for (const related of relatedScrutins) {
      links.relatedVotes.push({
        url: `/parlement/votes/${related.slug}`,
        label: related.title.slice(0, 80),
      });
    }
  }

  const notableVoters = await db.vote.findMany({
    where: { scrutinId: scrutin.id, position: { in: ["POUR", "CONTRE"] } },
    include: {
      politician: {
        select: { slug: true, firstName: true, lastName: true, prominenceScore: true },
      },
    },
    orderBy: { politician: { prominenceScore: "desc" } },
    take: 6,
  });
  const pourVoters = notableVoters
    .filter(
      (v: { position: string; politician: { slug: string | null } }) =>
        v.position === "POUR" && v.politician.slug
    )
    .slice(0, 2);
  const contreVoters = notableVoters
    .filter(
      (v: { position: string; politician: { slug: string | null } }) =>
        v.position === "CONTRE" && v.politician.slug
    )
    .slice(0, 2);
  for (const v of [...pourVoters, ...contreVoters]) {
    links.politicians.push({
      url: `/politiques/${v.politician.slug}`,
      label: `${v.politician.firstName} ${v.politician.lastName}`,
      position: v.position === "POUR" ? "pour" : "contre",
    });
  }

  const input: CitizenImpactInput = {
    title: scrutin.title,
    summary: scrutin.summary,
    theme: scrutin.theme,
    result: scrutin.result as "ADOPTED" | "REJECTED",
    votesFor: scrutin.votesFor,
    votesAgainst: scrutin.votesAgainst,
    votesAbstain: scrutin.votesAbstain,
    chamber: scrutin.chamber as "AN" | "SENAT",
    votingDate: scrutin.votingDate.toISOString().split("T")[0]!,
    dossierTitle: context.dossierTitle,
    // Le résumé du dossier décrit le texte entier, pas la partie votée.
    dossierSummary: isPartVote ? null : context.dossierSummary,
    sourcePageText: context.sourcePageText,
    debateExcerpt,
    substanceBlocks: resolved.blocks,
    substanceDepth: resolved.substanceDepth,
    hasLinkedAmendment: scrutin.amendmentLinks.length > 0,
    procedureFact: buildProcedureFact({
      scope: classifyVoteScope(scrutin.title),
      result: scrutin.result as "ADOPTED" | "REJECTED",
      chamber: scrutin.chamber as "AN" | "SENAT",
      dossierStatus: scrutin.dossierLegislatif?.status ?? null,
      decisionCode: findDecisionCodeForVote(
        scrutin.dossierLegislatif?.timeline,
        scrutin.externalId
      ),
    }),
    links,
  };

  return {
    scrutinId: scrutin.id,
    slug: scrutin.slug,
    title: scrutin.title,
    hasLinkedAmendment: input.hasLinkedAmendment,
    isAmendmentVote: isAmendmentVote(scrutin),
    canDescribeMeasure: canDescribeVotedMeasure({
      type: scrutin.type,
      title: scrutin.title,
      substanceDepth: resolved.substanceDepth,
    }),
    substanceDepth: resolved.substanceDepth,
    policyTitle: scrutin.policyTitle,
    contextHit,
    input,
  };
}

/** Everything the model was given, as plain text, for the grounding check. */
export function citizenImpactSources(prepared: PreparedCitizenImpact): string[] {
  const i = prepared.input;
  return [
    i.title,
    i.summary,
    i.dossierTitle,
    i.dossierSummary,
    i.sourcePageText,
    i.debateExcerpt,
    i.procedureFact,
    ...i.substanceBlocks.map((b) => b.text),
    i.links.dossierLabel,
    ...i.links.relatedVotes.map((v) => v.label),
    ...i.links.politicians.map((p) => p.label),
  ].filter((x): x is string => Boolean(x));
}

export async function generateScrutinCitizenImpacts(options?: {
  limit?: number;
  force?: boolean;
  skipScrape?: boolean;
  /** Never write to the DB (audit / report mode). */
  dryRun?: boolean;
  /** Restrict processing to these scrutin ids. ALWAYS scoped first in the
   *  WHERE, so a targeted run can never touch the rest of the table. */
  scrutinIds?: string[];
  /** No new scrutin is started once this much time has passed, so that a caller with a
   *  hard time limit (a serverless step) is never cut in the middle of a write. The wait
   *  after a rate-limit response comes on top: leave room for one call and one wait. */
  timeBudgetMs?: number;
}): Promise<ScrutinCitizenImpactsResult> {
  const {
    limit,
    force = false,
    skipScrape = true,
    dryRun = false,
    scrutinIds,
    timeBudgetMs,
  } = options ?? {};
  const startedAt = Date.now();

  const stats: ScrutinCitizenImpactsResult = {
    processed: 0,
    generated: 0,
    skipped: 0,
    skippedIncoherent: 0,
    skippedUngrounded: 0,
    skippedOverclaim: 0,
    skippedNoSubstance: 0,
    contextHits: 0,
    errors: [],
    outcomes: [],
    stoppedEarly: false,
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const whereClause: any = {};
  if (scrutinIds && scrutinIds.length > 0) {
    whereClause.id = { in: scrutinIds };
  }
  if (!force) {
    whereClause.citizenImpact = null;
  }
  whereClause.summary = { not: null };
  // A motion de censure records only the votes for: fed "Contre: 0", the model wrote unanimity,
  // votes against, and "289 voix sur 577" on days when fewer seats were filled. Its page carries
  // the template summary and the official figures instead.
  whereClause.AND = [AMENDMENT_VOTE_LINKED_OR_OTHER_WHERE, NOT_MOTION_DE_CENSURE_WHERE];

  const scrutins = await db.scrutin.findMany({
    where: whereClause,
    orderBy: { votingDate: "desc" },
    select: { id: true },
  });

  log.info(
    `[citizen-impacts] Found ${scrutins.length} scrutins to process${dryRun ? " (dry-run)" : ""}`
  );

  if (scrutins.length === 0) {
    return stats;
  }

  // `limit` budgets model calls, not candidates: a refused candidate stays
  // eligible, so a candidate budget would re-select it on every run and starve
  // older scrutins that can be generated.
  let modelCalls = 0;
  for (let i = 0; i < scrutins.length; i++) {
    if (limit && modelCalls >= limit) break;
    if (timeBudgetMs !== undefined && Date.now() - startedAt > timeBudgetMs) {
      stats.stoppedEarly = true;
      break;
    }
    const id = scrutins[i]!.id;

    try {
      const prepared = await prepareCitizenImpactInput(id, { skipScrape });
      if (!prepared) {
        stats.skipped++;
        stats.processed++;
        stats.outcomes.push({ id, slug: null, title: null, outcome: "missing" });
        continue;
      }
      const row = { id, slug: prepared.slug, title: prepared.title };
      if (prepared.contextHit) stats.contextHits++;

      if (!prepared.canDescribeMeasure) {
        stats.skippedNoSubstance++;
        stats.processed++;
        stats.outcomes.push({ ...row, outcome: "no_substance" });
        continue;
      }

      modelCalls++;
      const result = await generateCitizenImpact(prepared.input);
      stats.processed++;

      if (result.confidence < 40) {
        stats.skipped++;
        stats.outcomes.push({
          ...row,
          outcome: "low_confidence",
          detail: `confiance ${result.confidence}`,
          text: result.citizenImpact,
        });
        continue;
      }

      // Sequel, promulgation and scope claims the sources do not carry are refused, not
      // repaired: the row stays null and a later run regenerates it.
      const overclaims = findProceduralOverclaims(result.citizenImpact, {
        scope: classifyVoteScope(prepared.title),
        hasProcedureFact: Boolean(prepared.input.procedureFact),
      });
      if (overclaims.length > 0) {
        const detail = overclaims.map((o) => `${o.code} « ${o.excerpt} »`).join(" ; ");
        stats.skippedOverclaim++;
        stats.outcomes.push({ ...row, outcome: "overclaim", detail, text: result.citizenImpact });
        log.warn(`[citizen-impacts] NOT PERSISTED for ${prepared.slug ?? id} (${detail})`);
        continue;
      }

      // Coherence guard: for amendment-linked scrutins, the generated impact must
      // echo the official reference (approved policy title, else resolved amendment
      // substance). Runs whenever the scrutin is amendment-linked — NOT only when
      // substance resolved: assessCoherence can check against the policy title even
      // with empty blocks, and when NO reference exists at all (substance not yet
      // resolved AND no policy title) we cannot tell whether the model described
      // THIS amendment or drifted onto the broad dossier — so we refuse to persist.
      // Better an empty "en bref" than a confident wrong one; a later run
      // regenerates once a reference exists, since the row stays null.
      if (prepared.hasLinkedAmendment || prepared.isAmendmentVote) {
        const verdict = assessCoherence({
          text: result.citizenImpact,
          policyTitle: prepared.policyTitle?.policyTitle ?? null,
          policySubtitle: prepared.policyTitle?.policySubtitle ?? null,
          blocks: prepared.input.substanceBlocks,
        });
        if (verdict.referenceUsed === "none" || !verdict.coherent) {
          stats.skippedIncoherent++;
          stats.outcomes.push({
            ...row,
            outcome: "incoherent",
            detail: `couverture ${verdict.coverage.toFixed(2)}, référence ${verdict.referenceUsed}`,
            text: result.citizenImpact,
          });
          log.warn(
            `[citizen-impacts] NOT PERSISTED for ${prepared.slug ?? id} ` +
              `(coverage ${verdict.coverage.toFixed(2)}, ref=${verdict.referenceUsed})`
          );
          continue;
        }
      }

      // Names the text cites must exist in what the model was given.
      const ungrounded = findUngroundedNames(result.citizenImpact, citizenImpactSources(prepared));
      if (ungrounded.length > 0) {
        stats.skippedUngrounded++;
        stats.outcomes.push({
          ...row,
          outcome: "ungrounded",
          detail: `noms absents des sources : ${ungrounded.join(", ")}`,
          text: result.citizenImpact,
        });
        log.warn(
          `[citizen-impacts] NOT PERSISTED for ${prepared.slug ?? id} (noms absents des sources: ${ungrounded.join(", ")})`
        );
        continue;
      }

      if (!dryRun) {
        await db.scrutin.update({
          where: { id },
          data: { citizenImpact: result.citizenImpact, citizenImpactDate: new Date() },
        });
      }

      stats.generated++;
      stats.outcomes.push({ ...row, outcome: "generated", text: result.citizenImpact });

      if (i < scrutins.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, AI_RATE_LIMIT_MS));
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      stats.errors.push(`${id}: ${errorMsg}`);
      stats.processed++;
      stats.outcomes.push({
        id,
        slug: null,
        title: null,
        outcome: "error",
        detail: errorMsg.slice(0, 160),
      });

      if (errorMsg.includes("429") || errorMsg.includes("rate")) {
        log.info("[citizen-impacts] Rate limited, waiting 30s...");
        await new Promise((resolve) => setTimeout(resolve, AI_429_BACKOFF_MS));
      }
    }
  }

  return stats;
}

// ============================================
// COHERENCE AUDIT (read-only report, no LLM, no writes)
// ============================================

export interface CitizenImpactCoherenceAuditRow {
  scrutinId: string;
  slug: string | null;
  title: string;
  coverage: number;
  referenceUsed: CoherenceVerdict["referenceUsed"];
  policyTitle: string | null;
}

export interface CitizenImpactCoherenceAudit {
  scanned: number;
  incoherent: CitizenImpactCoherenceAuditRow[];
}

/**
 * Read-only report: scans amendment-linked scrutins that already have a citizen
 * impact and flags the ones whose EXISTING impact is incoherent with the
 * official reference. No model call, no write. Backing for the dry-run report
 * that scopes a future backfill.
 */
export async function auditCitizenImpactCoherence(options?: {
  limit?: number;
}): Promise<CitizenImpactCoherenceAudit> {
  const scrutins = await db.scrutin.findMany({
    where: { citizenImpact: { not: null }, amendmentLinks: { some: {} } },
    orderBy: { votingDate: "desc" },
    select: {
      id: true,
      slug: true,
      title: true,
      citizenImpact: true,
      policyTitle: { select: { policyTitle: true, policySubtitle: true } },
    },
    ...(options?.limit ? { take: options.limit } : {}),
  });

  const incoherent: CitizenImpactCoherenceAuditRow[] = [];

  for (const s of scrutins) {
    const resolved = await resolveSubstanceSources(s.id);
    const verdict = assessCoherence({
      text: s.citizenImpact!,
      policyTitle: s.policyTitle?.policyTitle ?? null,
      policySubtitle: s.policyTitle?.policySubtitle ?? null,
      blocks: resolved.blocks,
    });
    if (!verdict.coherent) {
      incoherent.push({
        scrutinId: s.id,
        slug: s.slug,
        title: s.title,
        coverage: verdict.coverage,
        referenceUsed: verdict.referenceUsed,
        policyTitle: s.policyTitle?.policyTitle ?? null,
      });
    }
  }

  return { scanned: scrutins.length, incoherent };
}
