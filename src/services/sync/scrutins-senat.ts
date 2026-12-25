/**
 * Votes Sénat sync service
 *
 * Imports scrutins and individual votes from senat.fr.
 * Scrapes session pages for scrutin lists, fetches HTML metadata
 * and JSON vote data, then upserts Scrutin + Vote records.
 */

import { db } from "@/lib/db";
import { syncMetadata, hashContent, hashVotes, ProgressTracker } from "@/lib/sync";
import { computeGroupPositionsForScrutin } from "@/services/sync/compute-group-positions";
import { writeVotesForScrutin } from "@/services/sync/scrutins-vote-writer";
import { HTTPClient, isConnectionFailure } from "@/lib/api/http-client";
import { decodeHtmlEntities, parseFrenchDate } from "@/lib/parsing";
import { removeTags } from "@/lib/parsing/html-utils";
import { generateUniqueSlug } from "@/lib/utils";
import { buildScrutinSlugBase } from "@/lib/votes/scrutin-slug";
import { extractScrutinNumber } from "@/lib/votes/scrutin-number";
import { VotePosition, VotingResult, DataSource, Chamber } from "@/generated/prisma";
import { classifyScrutinTitle } from "@/lib/scrutin-type";
import { applySenateVoteCorrections } from "@/lib/votes/senate-corrections";
import { scrutinSequence } from "@/lib/votes/scrutin-order";
import {
  buildSenateDossierIndex,
  extractSenateDossierKey,
  planSenateScrutinRefresh,
} from "@/lib/votes/senate-dossier-link";
import { SENAT_RATE_LIMIT_MS } from "@/config/rate-limits";
import {
  assessSenateVoteSource,
  mapSenateVotePosition,
  type SenateSourceVote,
} from "@/lib/votes/senate-participation";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("scrutins-senat");

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const BASE_URL = "https://www.senat.fr";

const FIRST_SESSION = 2006;

/**
 * Session year in progress at `now`. The ordinary session opens on the first working
 * day of October (Constitution, art. 28): "2026" is the 2026-2027 session.
 */
export function currentSenateSession(now: Date = new Date()): number {
  return now.getUTCMonth() >= 9 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

/**
 * Sessions from the current one down to 2006. Computed from the date so that a new
 * session is read from its first day, with no code change.
 */
export function availableSenateSessions(now: Date = new Date()): number[] {
  const sessions: number[] = [];
  for (let year = currentSenateSession(now); year >= FIRST_SESSION; year--) sessions.push(year);
  return sessions;
}

export const AVAILABLE_SESSIONS = availableSenateSessions();

const senatClient = new HTTPClient({
  baseUrl: BASE_URL,
  rateLimitMs: SENAT_RATE_LIMIT_MS,
  timeout: 30000,
  retries: 3,
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ScrutinMetadata {
  number: number;
  date: Date;
  title: string;
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  officialVoters: number | null;
  officialNonVoters: number | null;
  result: VotingResult;
  sourceUrl: string;
  /** File name of the Sénat dossier the page links to (`pjlf2027`), when it names exactly one. */
  senatDossierKey: string | null;
}

export interface ScrutinsSenatSyncStats {
  scrutinsProcessed: number;
  scrutinsCreated: number;
  scrutinsUpdated: number;
  scrutinsSkipped: number;
  votesCreated: number;
  votesSkipped: number;
  cursorSkipped: number;
  errors: string[];
  senatorsNotFound: Set<string>;
  /** senat.fr could not be reached from this machine; the next run catches up (cursor). */
  deferred?: string;
}

/**
 * Written each time the scrutin list is read, so that an outage can be told from a runner
 * that senat.fr does not let in.
 */
const SENATE_REACHED_KEY = "votes-senat:reachable";

/**
 * How long senat.fr may stay out of reach before the sync fails instead of waiting. Three daily
 * runs, each with a second try on another runner: missing a whole day means more than a few
 * blocked runners.
 */
export const SENATE_MAX_UNREACHABLE_MS = 24 * 60 * 60 * 1000;

/**
 * Whether a run that could not connect to senat.fr may report "deferred" rather than fail.
 * The cursor makes the next run pick up every scrutin missed in between, so nothing is lost
 * while the last successful read stays recent. With no record, the outage cannot be dated: fail.
 */
export function shouldDeferSenateOutage(lastReachedAt: Date | null, now: Date): boolean {
  if (!lastReachedAt) return false;
  return now.getTime() - lastReachedAt.getTime() < SENATE_MAX_UNREACHABLE_MS;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export interface SenateCursorOutcome {
  number: number;
  outcome: "PROCESSED" | "RETRY";
}

export function getNextSenateCursor(
  currentCursor: number,
  outcomes: SenateCursorOutcome[]
): number {
  const highestProcessed = outcomes.reduce(
    (highest, result) =>
      result.outcome === "PROCESSED" ? Math.max(highest, result.number) : highest,
    currentCursor
  );
  const lowestRetry = outcomes.reduce<number | null>(
    (lowest, result) =>
      result.outcome === "RETRY" && result.number > currentCursor
        ? Math.min(lowest ?? result.number, result.number)
        : lowest,
    null
  );

  // The cursor skips every lower or equal number on later incremental runs.
  // Keep it immediately behind the first rejected scrutin so temporary source
  // gaps are retried, while already completed lower numbers can still advance it.
  return lowestRetry === null ? highestProcessed : Math.min(highestProcessed, lowestRetry - 1);
}

export function shouldSaveSenateCursor(
  dryRun: boolean,
  force: boolean,
  currentCursor: number,
  nextCursor: number
): boolean {
  return !dryRun && (force || nextCursor > currentCursor);
}

export function shouldRewriteSenateVotes(resolvedVotes: number): boolean {
  return resolvedVotes > 0;
}

/**
 * Get list of scrutin numbers from a session page
 */
async function getScrutinListForSession(session: number): Promise<string[]> {
  const { data: html } = await senatClient.getText(`/scrutin-public/scr${session}.html`, {
    skipCache: true,
  });

  const regex = new RegExp(`(?:/scrutin-public/)?${session}/scr${session}-(\\d+)\\.html`, "g");
  const numbers: string[] = [];
  let match;

  while ((match = regex.exec(html)) !== null) {
    if (!numbers.includes(match[1]!)) {
      numbers.push(match[1]!);
    }
  }

  return numbers.sort((a, b) => parseInt(b) - parseInt(a));
}

/**
 * Parse scrutin metadata from HTML page
 */
export function parseScrutinMetadata(
  html: string,
  session: number,
  number: string
): ScrutinMetadata | null {
  try {
    const decodedHtml = decodeHtmlEntities(html);
    const textContent = removeTags(decodedHtml, " ").replace(/\s+/g, " ");

    // Extract title — prefer <p class="page-lead"> (descriptive) over h1 (generic "Scrutin n°X")
    const pageLeadMatch = decodedHtml.match(/<p\s+class="page-lead">([\s\S]*?)<\/p>/i);
    const h1Match = decodedHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);

    let title = `Scrutin n°${number}`;
    if (pageLeadMatch) {
      const leadText = removeTags(pageLeadMatch[1]!, " ").replace(/\s+/g, " ").trim();
      if (leadText.length > 5) {
        title = leadText;
      }
    } else if (h1Match) {
      const h1Text = removeTags(h1Match[1]!, " ")
        .replace(/\s*En savoir plus\s*/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (h1Text.length > 5) {
        title = h1Text;
      }
    }

    // Extract date — format: "séance du 11 juillet 2025"
    // Use [\wÀ-ÿ]+ to match French month names with accents
    const dateMatch = textContent.match(/séance\s+du\s+(\d{1,2})\s+([\wÀ-ÿ]+)\s+(\d{4})/i);
    let date = new Date();

    if (dateMatch) {
      const parsed = parseFrenchDate(`${dateMatch[1]} ${dateMatch[2]} ${dateMatch[3]}`);
      if (parsed) date = parsed;
    }

    // Extract vote counts
    const forMatch =
      html.match(/<strong>\s*(\d+)\s*<\/strong>\s*pour/i) ||
      textContent.match(/(\d+)\s+pour(?!\s+part)/i);
    const againstMatch =
      html.match(/<strong>\s*(\d+)\s*<\/strong>\s*contre/i) || textContent.match(/(\d+)\s+contre/i);
    const abstainMatch =
      textContent.match(/abstention[s]?\s*:?\s*(\d+)/i) ||
      html.match(/<strong>\s*(\d+)\s*<\/strong>\s*abstention/i);

    const votesFor = forMatch ? parseInt(forMatch[1]!) : 0;
    const votesAgainst = againstMatch ? parseInt(againstMatch[1]!) : 0;
    const votesAbstain = abstainMatch ? parseInt(abstainMatch[1]!) : 0;
    const votersMatch = textContent.match(/(\d+)\s+votants/i);
    const nonVotersMatch = textContent.match(
      /N['’]ont\s+pas\s+pris\s+part\s+au\s+vote\s*:?\s*(\d+)/i
    );

    // Determine result
    const hasAdoption = /Le\s+Sénat\s+a\s+adopté|a\s+été\s+adopté/i.test(textContent);
    const hasRejection = /n['']a\s+pas\s+adopté|a\s+été\s+rejeté|rejet/i.test(textContent);
    const result: VotingResult = hasAdoption && !hasRejection ? "ADOPTED" : "REJECTED";

    return {
      number: parseInt(number),
      date,
      title,
      votesFor,
      votesAgainst,
      votesAbstain,
      officialVoters: votersMatch ? parseInt(votersMatch[1]!, 10) : null,
      officialNonVoters: nonVotersMatch ? parseInt(nonVotersMatch[1]!, 10) : null,
      result,
      sourceUrl: `${BASE_URL}/scrutin-public/${session}/scr${session}-${number}.html`,
      senatDossierKey: extractSenateDossierKey(html),
    };
  } catch (error) {
    log.error(`Error parsing scrutin metadata: ${error}`);
    return null;
  }
}

/**
 * Fetch individual votes from JSON endpoint
 */
async function fetchVotesJson(session: number, number: string): Promise<SenateSourceVote[]> {
  const { data } = await senatClient.get<{ votes?: SenateSourceVote[] }>(
    `/scrutin-public/${session}/scr${session}-${number}.json`,
    { skipCache: true }
  );
  if (!Array.isArray(data.votes)) {
    throw new Error("Réponse JSON Sénat sans liste de votes");
  }
  return data.votes;
}

function senateVotesSourceUrl(session: number, number: string): string {
  return `${BASE_URL}/scrutin-public/${session}/scr${session}-${number}.json`;
}

function hashSenateSourceVotes(votes: SenateSourceVote[]): string {
  return hashContent(JSON.stringify(votes));
}

/**
 * Build map of Senate matricule -> politician ID
 */
async function buildMatriculeToIdMap(): Promise<Map<string, string>> {
  const externalIds = await db.externalId.findMany({
    where: {
      source: DataSource.SENAT,
      politicianId: { not: null },
    },
    select: { externalId: true, politicianId: true },
  });

  const map = new Map<string, string>();
  for (const ext of externalIds) {
    if (ext.politicianId) {
      map.set(ext.externalId, ext.politicianId);
      if (ext.externalId.endsWith("F")) {
        map.set(ext.externalId.slice(0, -1), ext.politicianId);
      }
    }
  }

  return map;
}

/** One read for the whole run: the dossiers that have an address on senat.fr. */
async function loadSenateDossierIndex(): Promise<Map<string, string>> {
  const dossiers = await db.legislativeDossier.findMany({
    where: { senatUrl: { not: null } },
    select: { id: true, senatUrl: true },
  });
  return buildSenateDossierIndex(dossiers);
}

/**
 * Generate a unique slug for a Sénat scrutin (with "senat-" prefix)
 */
async function generateUniqueScrutinSlug(
  externalId: string,
  date: Date,
  title: string
): Promise<string> {
  const baseSlug = buildScrutinSlugBase({
    chamber: "SENAT",
    date,
    number: extractScrutinNumber(externalId),
    title,
  });
  return generateUniqueSlug(baseSlug, (s) =>
    db.scrutin.findUnique({ where: { slug: s } }).then(Boolean)
  );
}

/**
 * Determine legislature from session year
 */
export function sessionToLegislature(session: number): number {
  if (session >= 2026) return 2026;
  if (session >= 2023) return 2023;
  if (session >= 2020) return 2020;
  if (session >= 2017) return 2017;
  if (session >= 2014) return 2014;
  if (session >= 2011) return 2011;
  if (session >= 2008) return 2008;
  return session;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Sync votes from Sénat
 */
export async function syncScrutinsSenat(
  session: number | null = null,
  dryRun: boolean = false,
  todayOnly: boolean = false,
  force: boolean = false
): Promise<ScrutinsSenatSyncStats> {
  const stats: ScrutinsSenatSyncStats = {
    scrutinsProcessed: 0,
    scrutinsCreated: 0,
    scrutinsUpdated: 0,
    scrutinsSkipped: 0,
    votesCreated: 0,
    votesSkipped: 0,
    cursorSkipped: 0,
    errors: [],
    senatorsNotFound: new Set<string>(),
  };

  try {
    // Build matricule map
    log.info("Building matricule to politician ID map...");
    const matriculeToId = await buildMatriculeToIdMap();
    log.info(`✓ Found ${matriculeToId.size} senators with Sénat IDs in database\n`);
    const dossierIndex = await loadSenateDossierIndex();

    // Determine which sessions to process
    const sessionsToProcess = session !== null ? [session] : AVAILABLE_SESSIONS;
    log.info(`Processing sessions: ${sessionsToProcess.join(", ")}\n`);

    for (const currentSession of sessionsToProcess) {
      log.info(`\n--- Session ${currentSession}-${currentSession + 1} ---`);

      const sessionKey = `votes-senat:${currentSession}`;

      // Get list of scrutins for this session
      log.info(`Fetching scrutin list for session ${currentSession}...`);
      let scrutinNumbers: string[];

      try {
        scrutinNumbers = await getScrutinListForSession(currentSession);
      } catch (error) {
        // Une session illisible n'est pas une session vide : le sync doit échouer, sinon
        // le workflow finit en succès avec 0 scrutin traité (constaté le 2026-11-08).
        const message = error instanceof Error ? error.message : String(error);
        // Sauf quand senat.fr refuse simplement la connexion à cette machine : le passage
        // suivant, depuis un autre runner, rattrape tout grâce au curseur.
        if (session !== null && isConnectionFailure(error)) {
          const lastReachedAt = (await syncMetadata.get(SENATE_REACHED_KEY))?.lastSyncAt ?? null;
          const lastReached = lastReachedAt?.toISOString() ?? "jamais";
          if (shouldDeferSenateOutage(lastReachedAt, new Date())) {
            stats.deferred = `senat.fr injoignable depuis cette machine (${message}). Dernière lecture réussie : ${lastReached}.`;
            log.warn(`⚠️ ${stats.deferred}`);
            continue;
          }
          log.error(`⚠️ senat.fr injoignable, dernière lecture réussie : ${lastReached}`);
        }
        log.error(`⚠️ Could not fetch session ${currentSession}: ${message}`);
        stats.errors.push(`Session ${currentSession} : liste des scrutins illisible (${message})`);
        continue;
      }

      log.info(`✓ Found ${scrutinNumbers.length} scrutins for session ${currentSession}\n`);
      if (!dryRun) await syncMetadata.set(SENATE_REACHED_KEY, {});

      if (scrutinNumbers.length === 0) continue;

      // Cursor-based incremental sync
      let cursorNum = 0;
      if (!force && !todayOnly) {
        const prevState = await syncMetadata.get(sessionKey);
        if (prevState?.cursor) {
          cursorNum = parseInt(prevState.cursor, 10);
          if (!isNaN(cursorNum) && cursorNum > 0) {
            log.info(`Cursor: resuming from n°${cursorNum} (skipping already processed)`);
          }
        }
      }

      // Process each scrutin. The final cursor must retain every hole that
      // needs another attempt, even though the source list is descending.
      const cursorOutcomes: SenateCursorOutcome[] = [];

      const progress = new ProgressTracker({
        total: scrutinNumbers.length,
        label: `Session ${currentSession}`,
        logInterval: 20,
      });

      for (let i = 0; i < scrutinNumbers.length; i++) {
        const number = scrutinNumbers[i];
        const numInt = parseInt(number!, 10);

        // Skip scrutins already processed (cursor-based)
        if (!force && !todayOnly && cursorNum > 0 && numInt <= cursorNum) {
          stats.cursorSkipped++;
          progress.tick();
          continue;
        }

        try {
          // Fetch HTML page for metadata
          const { data: html } = await senatClient.getText(
            `/scrutin-public/${currentSession}/scr${currentSession}-${number}.html`,
            { skipCache: true }
          );

          // Parse metadata
          const metadata = parseScrutinMetadata(html, currentSession, number!);
          if (!metadata) {
            stats.scrutinsSkipped++;
            cursorOutcomes.push({ number: numInt, outcome: "RETRY" });
            progress.tick();
            continue;
          }

          // Filter by today's date if --today flag is set
          if (todayOnly) {
            const today = new Date().toISOString().split("T")[0];
            const scrutinDate = metadata.date.toISOString().split("T")[0];
            if (scrutinDate! < today!) break;
            if (scrutinDate !== today) {
              stats.scrutinsSkipped++;
              progress.tick();
              continue;
            }
          }

          // Fetch votes JSON, then apply the corrections read from the official page
          const externalId = `SENAT-${currentSession}-${number}`;
          const sourceVotes = await fetchVotesJson(currentSession, number!);
          const votes = applySenateVoteCorrections(externalId, sourceVotes);
          const officialTotals =
            metadata.officialVoters == null || metadata.officialNonVoters == null
              ? null
              : {
                  voters: metadata.officialVoters,
                  nonVoters: metadata.officialNonVoters,
                  votesFor: metadata.votesFor,
                  votesAgainst: metadata.votesAgainst,
                  votesAbstain: metadata.votesAbstain,
                };
          const sourceAssessment = officialTotals
            ? assessSenateVoteSource(votes, officialTotals)
            : {
                status: "INVALID" as const,
                expectedCount: 0,
                observedCount: votes.length,
                reason: "official_totals_missing",
              };
          const sourceUrl = senateVotesSourceUrl(currentSession, number!);
          const sourceHash = hashSenateSourceVotes(sourceVotes);
          const fetchedAt = new Date();

          if (!dryRun) {
            const existing = await db.scrutin.findUnique({
              where: { externalId },
            });

            const scrutinData = {
              externalId,
              title: metadata.title,
              description: null,
              votingDate: metadata.date,
              sequence: scrutinSequence(externalId),
              legislature: sessionToLegislature(currentSession),
              chamber: Chamber.SENAT,
              votesFor: metadata.votesFor,
              votesAgainst: metadata.votesAgainst,
              votesAbstain: metadata.votesAbstain,
              result: metadata.result,
              sourceUrl: metadata.sourceUrl,
              type: classifyScrutinTitle(metadata.title),
            };

            // The official page names the dossier: set or corrected, never removed here.
            const dossierLegislatifId = metadata.senatDossierKey
              ? (dossierIndex.get(metadata.senatDossierKey) ?? null)
              : null;

            let scrutin;
            if (existing) {
              const updateData: typeof scrutinData & {
                slug?: string;
                dossierLegislatifId?: string;
              } = { ...scrutinData };
              if (dossierLegislatifId) updateData.dossierLegislatifId = dossierLegislatifId;
              if (!existing.slug) {
                updateData.slug = await generateUniqueScrutinSlug(
                  externalId,
                  metadata.date,
                  metadata.title
                );
              }
              scrutin = await db.scrutin.update({
                where: { id: existing.id },
                data: updateData,
              });
              stats.scrutinsUpdated++;
            } else {
              const slug = await generateUniqueScrutinSlug(
                externalId,
                metadata.date,
                metadata.title
              );
              scrutin = await db.scrutin.create({
                data: { ...scrutinData, slug, dossierLegislatifId },
              });
              stats.scrutinsCreated++;
            }

            const pendingImport = {
              sourceUrl,
              fetchedAt,
              expectedCount: sourceAssessment.expectedCount,
              observedCount: sourceAssessment.observedCount,
              resolvedCount: 0,
              sourceHash,
              // COMPLETE is set only after the local vote rewrite succeeds.
              status:
                sourceAssessment.status === "COMPLETE"
                  ? ("INCOMPLETE" as const)
                  : sourceAssessment.status,
              statusReason:
                sourceAssessment.status === "COMPLETE"
                  ? "pending_local_vote_rewrite"
                  : sourceAssessment.reason,
            };
            await db.scrutinVoteImport.upsert({
              where: { scrutinId: scrutin.id },
              create: { scrutinId: scrutin.id, ...pendingImport },
              update: pendingImport,
            });

            if (sourceAssessment.status !== "COMPLETE") {
              stats.scrutinsSkipped++;
              stats.errors.push(
                `Session ${currentSession} n°${number}: source nominative ${sourceAssessment.status.toLowerCase()} (${sourceAssessment.reason})`
              );
              cursorOutcomes.push({ number: numInt, outcome: "RETRY" });
              progress.tick();
              continue;
            }

            // Process only validated source rows. Unknown codes cannot reach this mapping.
            const votesToCreate: { politicianId: string; position: VotePosition }[] = [];

            for (const vote of votes) {
              const politicianId = matriculeToId.get(vote.matricule);
              if (politicianId) {
                votesToCreate.push({
                  politicianId,
                  position: mapSenateVotePosition(vote.vote),
                });
              } else {
                stats.senatorsNotFound.add(vote.matricule);
              }
            }

            if (!shouldRewriteSenateVotes(votesToCreate.length)) {
              stats.scrutinsSkipped++;
              stats.errors.push(
                `Session ${currentSession} n°${number}: aucune identité de sénateur résolue`
              );
              await db.scrutinVoteImport.update({
                where: { scrutinId: scrutin.id },
                data: {
                  status: "INCOMPLETE",
                  statusReason: "no_resolved_senators",
                },
              });
              cursorOutcomes.push({ number: numInt, outcome: "RETRY" });
              progress.tick();
              continue;
            }

            // Check votes hash to skip unchanged scrutins
            const newHash = hashVotes(votesToCreate);

            if (scrutin.votesHash === newHash) {
              stats.votesSkipped += votesToCreate.length;
            } else {
              await writeVotesForScrutin({
                scrutinId: scrutin.id,
                votingDate: scrutin.votingDate,
                chamber: scrutin.chamber,
                scrutinType: scrutin.type,
                votes: votesToCreate,
              });

              await computeGroupPositionsForScrutin(scrutin.id);
              stats.votesCreated += votesToCreate.length;
            }

            await db.scrutinVoteImport.update({
              where: { scrutinId: scrutin.id },
              data: {
                resolvedCount: votesToCreate.length,
                status: "COMPLETE",
                statusReason: sourceAssessment.reason,
              },
            });
            await db.scrutin.update({
              where: { id: scrutin.id },
              data: { votesHash: newHash },
            });

            cursorOutcomes.push({ number: numInt, outcome: "PROCESSED" });
          } else {
            // Dry run: just count
            if (sourceAssessment.status === "COMPLETE") {
              const resolvedVotes = votes.filter((vote) =>
                matriculeToId.has(vote.matricule)
              ).length;
              for (const vote of votes) {
                if (!matriculeToId.has(vote.matricule)) {
                  stats.senatorsNotFound.add(vote.matricule);
                }
              }
              if (!shouldRewriteSenateVotes(resolvedVotes)) {
                stats.scrutinsSkipped++;
                stats.errors.push(
                  `Session ${currentSession} n°${number}: aucune identité de sénateur résolue`
                );
              } else {
                stats.scrutinsCreated++;
                stats.votesCreated += resolvedVotes;
              }
            } else {
              stats.scrutinsSkipped++;
              stats.errors.push(
                `Session ${currentSession} n°${number}: source nominative ${sourceAssessment.status.toLowerCase()} (${sourceAssessment.reason})`
              );
            }
          }

          stats.scrutinsProcessed++;
        } catch (err) {
          stats.errors.push(
            `Session ${currentSession} n°${number}: ${err instanceof Error ? err.message : String(err)}`
          );
          cursorOutcomes.push({ number: numInt, outcome: "RETRY" });
        }

        progress.update({
          processed: i + 1,
          created: stats.scrutinsCreated,
          updated: stats.scrutinsUpdated,
          skipped: stats.scrutinsSkipped,
          errors: stats.errors.length,
        });
      }

      progress.finish();

      // Update cursor for this session
      const nextCursor = getNextSenateCursor(cursorNum, cursorOutcomes);
      if (shouldSaveSenateCursor(dryRun, force, cursorNum, nextCursor)) {
        await syncMetadata.markCompleted(sessionKey, {
          cursor: String(nextCursor),
          itemCount: stats.scrutinsProcessed,
        });
      }
    }
  } catch (err) {
    stats.errors.push(`Fatal error: ${err instanceof Error ? err.message : String(err)}`);
  }

  return stats;
}

/**
 * Get statistics for Senate votes in the database
 */
export interface SenateRefreshStats {
  read: number;
  changed: number;
  linked: number;
  retitled: number;
  retyped: number;
  unmatchedDossier: number;
  errors: string[];
}

/**
 * Re-reads the official page of the Sénat scrutins already stored and aligns three fields on
 * it: dossier, title, type. Votes, counts and slugs are left alone, so a public address never
 * moves. Written for the scrutins imported before the dossier link was read, and safe to run
 * again: an aligned scrutin produces no write.
 */
export async function refreshSenateScrutinsFromSource(options: {
  apply: boolean;
  limit?: number;
  onlyUnlinked?: boolean;
}): Promise<SenateRefreshStats> {
  const stats: SenateRefreshStats = {
    read: 0,
    changed: 0,
    linked: 0,
    retitled: 0,
    retyped: 0,
    unmatchedDossier: 0,
    errors: [],
  };
  const dossierIndex = await loadSenateDossierIndex();
  const scrutins = await db.scrutin.findMany({
    where: {
      chamber: Chamber.SENAT,
      ...(options.onlyUnlinked ? { dossierLegislatifId: null } : {}),
    },
    select: { id: true, externalId: true, title: true, type: true, dossierLegislatifId: true },
    orderBy: [{ votingDate: "desc" }, { sequence: "desc" }],
    take: options.limit,
  });

  for (const scrutin of scrutins) {
    const ref = /^SENAT-(\d{4})-(\d+)$/.exec(scrutin.externalId);
    if (!ref) continue;
    const [, session, number] = ref;
    try {
      const { data: html } = await senatClient.getText(
        `/scrutin-public/${session}/scr${session}-${number}.html`,
        { skipCache: true }
      );
      const metadata = parseScrutinMetadata(html, Number(session), number!);
      if (!metadata) {
        stats.errors.push(`${scrutin.externalId} : page illisible`);
        continue;
      }
      stats.read++;
      const dossierId = metadata.senatDossierKey
        ? (dossierIndex.get(metadata.senatDossierKey) ?? null)
        : null;
      if (metadata.senatDossierKey && !dossierId) stats.unmatchedDossier++;

      const changes = planSenateScrutinRefresh(scrutin, {
        title: metadata.title,
        type: classifyScrutinTitle(metadata.title),
        dossierId,
      });
      if (!changes) continue;
      stats.changed++;
      if (changes.dossierLegislatifId) stats.linked++;
      if (changes.title) stats.retitled++;
      if (changes.type) stats.retyped++;
      if (options.apply) {
        await db.scrutin.update({
          where: { id: scrutin.id },
          data: {
            ...(changes.title ? { title: changes.title } : {}),
            ...(changes.type ? { type: classifyScrutinTitle(metadata.title) } : {}),
            ...(changes.dossierLegislatifId
              ? { dossierLegislatifId: changes.dossierLegislatifId }
              : {}),
          },
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      stats.errors.push(`${scrutin.externalId} : ${message}`);
    }
  }
  return stats;
}

export async function getScrutinsSenatStats(): Promise<{
  scrutinsCount: number;
  votesCount: number;
  sessions: Array<{ legislature: number; count: number }>;
}> {
  const scrutinsCount = await db.scrutin.count({
    where: { chamber: Chamber.SENAT },
  });
  const votesCount = await db.vote.count({
    where: { chamber: Chamber.SENAT },
  });
  const sessions = await db.scrutin.groupBy({
    by: ["legislature"],
    where: { chamber: Chamber.SENAT },
    _count: true,
    orderBy: { legislature: "desc" },
  });

  return {
    scrutinsCount,
    votesCount,
    sessions: sessions.map((s) => ({
      legislature: s.legislature ?? 0,
      count: s._count,
    })),
  };
}
