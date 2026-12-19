/**
 * Votes AN sync service
 *
 * Imports scrutins and individual votes from data.assemblee-nationale.fr (official Open Data).
 * Downloads a ZIP file containing JSON scrutins, parses them,
 * and upserts Scrutin + Vote records.
 */

import { db } from "@/lib/db";
import { syncMetadata, hashFile, hashVotes, ProgressTracker } from "@/lib/sync";
import { computeGroupPositionsForScrutin } from "@/services/sync/compute-group-positions";
import { writeVotesForScrutin } from "@/services/sync/scrutins-vote-writer";
import { generateUniqueSlug } from "@/lib/utils";
import { buildScrutinSlugBase } from "@/lib/votes/scrutin-slug";
import { extractScrutinNumber } from "@/lib/votes/scrutin-number";
import { VotePosition, VotingResult, DataSource } from "@/generated/prisma";
import { classifyScrutinTitle } from "@/lib/scrutin-type";
import * as fs from "fs";
import * as path from "path";
import * as https from "https";
import { createWriteStream, mkdirSync, mkdtempSync, rmSync, readdirSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { extractZip } from "@/lib/parsing/unzip";
import { safeJsonParseOrThrow } from "@/lib/api/safe-json";
import { createHash } from "crypto";
import { scrutinSequence } from "@/lib/votes/scrutin-order";
import {
  hashOfficialGroupSnapshot,
  parseOfficialGroupCountsDetailed,
} from "@/lib/scrutins/official-group-counts";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("scrutins-an");

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const LEGISLATURE = 17;
// Each run extracts into its own directory: a fixed path let one run delete the
// archive another was still reading (see the concurrency test).
const TEMP_DIR_PREFIX = "scrutins-an-";
const AN_SCRUTIN_UID = /^VTANR5L\d+V\d+$/;
const ZIP_URL_TEMPLATE =
  "https://data.assemblee-nationale.fr/static/openData/repository/{leg}/loi/scrutins/Scrutins.json.zip";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface DownloadResult {
  notModified: boolean;
  etag?: string;
}

interface ANScrutin {
  scrutin: {
    uid: string;
    numero: string;
    legislature: string;
    dateScrutin: string;
    seanceRef?: string | null;
    titre: string;
    objet?: {
      dossierLegislatif?: {
        dossierRef?: string | null;
        libelle?: string | null;
      } | null;
    } | null;
    typeVote?: {
      codeTypeVote?: string;
      libelleTypeVote?: string;
    } | null;
    sort: {
      code: string;
      libelle: string;
    };
    syntheseVote: {
      nombreVotants: string;
      suffragesExprimes: string;
      decompte: {
        pour: string;
        contre: string;
        abstentions: string;
        nonVotants: string;
      };
    };
    ventilationVotes: {
      organe: {
        groupes: {
          groupe: ANGroupeVote[];
        };
      };
    };
  };
}

interface ANGroupeVote {
  organeRef: string;
  nombreMembresGroupe: string;
  vote: {
    positionMajoritaire?: string;
    decompteVoix?: {
      pour?: string | number | null;
      contre?: string | number | null;
      abstentions?: string | number | null;
      nonVotants?: string | number | null;
      nonVotantsVolontaires?: string | number | null;
    } | null;
    decompteNominatif: {
      pours?: { votant: ANVotant | ANVotant[] } | null;
      contres?: { votant: ANVotant | ANVotant[] } | null;
      abstentions?: { votant: ANVotant | ANVotant[] } | null;
      nonVotants?: { votant: ANVotant | ANVotant[] } | null;
    };
  };
}

interface ANVotant {
  acteurRef: string;
  mandatRef: string;
}

export interface ScrutinsANSyncStats {
  scrutinsProcessed: number;
  scrutinsCreated: number;
  scrutinsUpdated: number;
  scrutinsSkipped: number;
  votesCreated: number;
  votesSkipped: number;
  errors: string[];
  politiciansNotFound: Set<string>;
}

export interface OfficialGroupSnapshotRow {
  sourceIndex: number;
  organeRef: string | null;
  memberCount: number | null;
  forCount: number | null;
  againstCount: number | null;
  abstainCount: number | null;
  nonVoterCount: number | null;
  voluntaryNonVoterCount: number | null;
  majorityPosition: string | null;
  issues: string[];
}

export interface OfficialGroupSnapshot {
  hash: string;
  sourceHash: string;
  sourceUrl: string;
  fetchedAt: Date;
  rows: OfficialGroupSnapshotRow[];
  issues: string[];
}

interface OfficialVoteMetadata {
  officialSeanceRef?: string | null;
  officialDossierRef?: string | null;
  officialDossierTitle?: string | null;
  codeTypeVote: string | null;
  libelleTypeVote: string | null;
}

interface ExistingOfficialGroupSnapshot {
  officialSeanceRef?: string | null;
  id: string;
  officialGroupsHash: string | null;
  officialGroupsSourceHash: string | null;
  officialGroupsSourceUrl: string | null;
  officialDossierRef: string | null;
  officialDossierTitle?: string | null;
  codeTypeVote: string | null;
  libelleTypeVote: string | null;
}

interface OfficialGroupSnapshotChanges {
  countsChanged: boolean;
  sourceChanged: boolean;
  metadataChanged: boolean;
}

function readOfficialDossierRef(scrutin: ANScrutin["scrutin"]): string | null | undefined {
  if (!scrutin.objet || !Object.prototype.hasOwnProperty.call(scrutin.objet, "dossierLegislatif")) {
    return undefined;
  }
  const dossier = scrutin.objet.dossierLegislatif;
  if (dossier === null) return null;
  if (!dossier || !Object.prototype.hasOwnProperty.call(dossier, "dossierRef")) return undefined;
  return dossier.dossierRef?.trim() || null;
}

/**
 * Title the payload gives to its dossier. Follows the reference: undefined when the payload does
 * not state one (the stored value is kept), null when it states none.
 */
function readOfficialDossierTitle(scrutin: ANScrutin["scrutin"]): string | null | undefined {
  if (readOfficialDossierRef(scrutin) === undefined) return undefined;
  return scrutin.objet?.dossierLegislatif?.libelle?.trim() || null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Download a file from URL with optional ETag for conditional requests.
 * Streaming binary download — does not use HTTPClient.
 */
function downloadFile(url: string, dest: string, etag?: string | null): Promise<DownloadResult> {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const headers: Record<string, string> = {};
    if (etag) {
      headers["If-None-Match"] = etag;
    }
    const options: https.RequestOptions = {
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      headers,
    };

    https
      .get(options, (response) => {
        if (response.statusCode === 304) {
          resolve({ notModified: true, etag: etag || undefined });
          return;
        }
        if (response.statusCode === 302 || response.statusCode === 301) {
          const redirectUrl = response.headers.location;
          if (redirectUrl) {
            downloadFile(redirectUrl, dest, etag).then(resolve).catch(reject);
            return;
          }
        }
        if (response.statusCode !== 200) {
          reject(new Error(`HTTP ${response.statusCode} for ${url}`));
          return;
        }
        const file = createWriteStream(dest);
        response.pipe(file);
        file.on("finish", () => {
          file.close();
          resolve({
            notModified: false,
            etag: response.headers.etag || undefined,
          });
        });
      })
      .on("error", (err) => {
        if (fs.existsSync(dest)) fs.unlinkSync(dest);
        reject(err);
      });
  });
}

/**
 * Extract individual votes from AN scrutin JSON format
 */
function extractVotes(scrutin: ANScrutin): Array<{ acteurRef: string; position: VotePosition }> {
  const votes: Array<{ acteurRef: string; position: VotePosition }> = [];

  const groupes = scrutin.scrutin.ventilationVotes?.organe?.groupes?.groupe;
  if (!groupes) return votes;

  for (const groupe of groupes) {
    const decompte = groupe.vote?.decompteNominatif;
    if (!decompte) continue;

    const extractVotants = (
      data: { votant: ANVotant | ANVotant[] } | null | undefined,
      position: VotePosition
    ) => {
      if (!data?.votant) return;
      const votants = Array.isArray(data.votant) ? data.votant : [data.votant];
      for (const v of votants) {
        if (v.acteurRef) {
          votes.push({ acteurRef: v.acteurRef, position });
        }
      }
    };

    extractVotants(decompte.pours, "POUR");
    extractVotants(decompte.contres, "CONTRE");
    extractVotants(decompte.abstentions, "ABSTENTION");
    extractVotants(decompte.nonVotants, "NON_VOTANT");
  }

  return votes;
}

/**
 * Build map of AN acteur ID -> politician ID
 */
async function buildActeurToIdMap(): Promise<Map<string, string>> {
  const externalIds = await db.externalId.findMany({
    where: {
      source: DataSource.ASSEMBLEE_NATIONALE,
      politicianId: { not: null },
    },
    select: { externalId: true, politicianId: true },
  });

  const map = new Map<string, string>();
  for (const ext of externalIds) {
    if (ext.politicianId) {
      map.set(ext.externalId, ext.politicianId);
    }
  }

  return map;
}

/**
 * Parse voting result code
 */
function parseVotingResult(code: string): VotingResult {
  return code.toLowerCase().includes("adopt") ? "ADOPTED" : "REJECTED";
}

/**
 * Generate a unique slug for an AN scrutin
 */
async function generateUniqueScrutinSlug(
  externalId: string,
  date: Date,
  title: string
): Promise<string> {
  const baseSlug = buildScrutinSlugBase({
    chamber: "AN",
    date,
    number: extractScrutinNumber(externalId),
    title,
  });
  return generateUniqueSlug(baseSlug, (s) =>
    db.scrutin.findUnique({ where: { slug: s } }).then(Boolean)
  );
}

/**
 * Build the independent official group snapshot for one raw AN scrutin.
 *
 * `sourceHash` is the hash of the raw JSON file, while `hash` is a stable hash
 * of the parsed official section. Keeping both lets the importer detect a
 * source change without coupling it to the nominative `votesHash`.
 */
export function buildOfficialGroupSnapshot(
  rawScrutin: unknown,
  sourceHash: string,
  sourceUrl: string,
  fetchedAt: Date
): OfficialGroupSnapshot {
  const parsed = parseOfficialGroupCountsDetailed(rawScrutin);
  const issues = [...parsed.issues];
  const rows: OfficialGroupSnapshotRow[] = [];

  for (const count of parsed.counts) {
    rows.push({
      sourceIndex: count.sourceIndex,
      organeRef: count.organeRef,
      memberCount: count.memberCount,
      forCount: count.forCount,
      againstCount: count.againstCount,
      abstainCount: count.abstainCount,
      nonVoterCount: count.nonVoterCount,
      voluntaryNonVoterCount: count.voluntaryNonVoterCount,
      majorityPosition: count.majorityPosition,
      issues: [...count.issues],
    });
  }

  return {
    hash: hashOfficialGroupSnapshot(parsed.counts, issues),
    sourceHash,
    sourceUrl,
    fetchedAt,
    rows,
    issues,
  };
}

function getOfficialGroupSnapshotChanges(
  existing: ExistingOfficialGroupSnapshot,
  snapshot: OfficialGroupSnapshot,
  metadata: OfficialVoteMetadata,
  force: boolean
): OfficialGroupSnapshotChanges {
  return {
    countsChanged: force || existing.officialGroupsHash !== snapshot.hash,
    sourceChanged:
      existing.officialGroupsSourceHash !== snapshot.sourceHash ||
      existing.officialGroupsSourceUrl !== snapshot.sourceUrl,
    metadataChanged:
      (metadata.officialSeanceRef !== undefined &&
        existing.officialSeanceRef !== metadata.officialSeanceRef) ||
      (metadata.officialDossierRef !== undefined &&
        existing.officialDossierRef !== metadata.officialDossierRef) ||
      (metadata.officialDossierTitle !== undefined &&
        (existing.officialDossierTitle ?? null) !== metadata.officialDossierTitle) ||
      existing.codeTypeVote !== metadata.codeTypeVote ||
      existing.libelleTypeVote !== metadata.libelleTypeVote,
  };
}

/**
 * Replace an official group snapshot only when its parsed hash changed.
 * Children and the scrutin-level provenance are updated in one transaction so
 * a public reader cannot observe half of a new official snapshot.
 */
async function persistOfficialGroupSnapshot(
  existing: ExistingOfficialGroupSnapshot,
  snapshot: OfficialGroupSnapshot,
  metadata: OfficialVoteMetadata,
  force: boolean
): Promise<boolean> {
  const { countsChanged, sourceChanged, metadataChanged } = getOfficialGroupSnapshotChanges(
    existing,
    snapshot,
    metadata,
    force
  );
  if (!countsChanged && !sourceChanged && !metadataChanged) return false;

  await db.$transaction(async (tx) => {
    if (countsChanged) {
      await tx.scrutinOfficialGroupCount.deleteMany({ where: { scrutinId: existing.id } });
      if (snapshot.rows.length > 0) {
        await tx.scrutinOfficialGroupCount.createMany({
          data: snapshot.rows.map((row) => ({ scrutinId: existing.id, ...row })),
        });
      }
    }
    await tx.scrutin.update({
      where: { id: existing.id },
      data: {
        ...(metadata.officialDossierRef !== undefined
          ? { officialDossierRef: metadata.officialDossierRef }
          : {}),
        ...(metadata.officialDossierTitle !== undefined
          ? { officialDossierTitle: metadata.officialDossierTitle }
          : {}),
        ...(metadata.officialSeanceRef !== undefined
          ? { officialSeanceRef: metadata.officialSeanceRef }
          : {}),
        codeTypeVote: metadata.codeTypeVote,
        libelleTypeVote: metadata.libelleTypeVote,
        ...(countsChanged || sourceChanged
          ? {
              officialGroupsHash: snapshot.hash,
              officialGroupsSourceHash: snapshot.sourceHash,
              officialGroupsSourceUrl: snapshot.sourceUrl,
              officialGroupsSourceFetchedAt: snapshot.fetchedAt,
              officialGroupsIssues: snapshot.issues,
            }
          : {}),
      },
    });
  });

  return true;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Sync votes from Assemblée nationale
 */
/** True when `dateScrutin` (YYYY-MM-DD) falls within the last `days` days, today included. */
export function isWithinLastDays(
  dateScrutin: string,
  days: number,
  now: Date = new Date()
): boolean {
  const voted = Date.parse(`${dateScrutin}T00:00:00Z`);
  if (Number.isNaN(voted)) return false;
  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return voted >= todayStart - days * 86_400_000;
}

/**
 * Archive cache key (ETag + content hash) of one AN sync mode.
 *
 * A run that reads only part of the archive (today, last N days) must never mark the
 * full-archive key as done: the AN publishes a day's votes one or two days late, so a
 * partial run would record the new ETag while skipping those votes, and the weekly full
 * sync would then get an HTTP 304 and skip them too.
 */
export function anArchiveSourceKey(
  legislature: number,
  mode: { officialGroupsOnly: boolean; partial: boolean }
): string {
  if (mode.officialGroupsOnly) return `official-groups-an-zip:${legislature}`;
  if (mode.partial) return `votes-an-zip:${legislature}:recent`;
  return `votes-an-zip:${legislature}`;
}

/**
 * `sinceDays` keeps only the scrutins of the last N days: the daily run refreshes the
 * official group counts of recent votes without reading the whole archive again.
 */
export async function syncScrutinsAN(
  legislature: number = LEGISLATURE,
  dryRun: boolean = false,
  todayOnly: boolean = false,
  force: boolean = false,
  officialGroupsOnly: boolean = false,
  sinceDays?: number
): Promise<ScrutinsANSyncStats> {
  const stats: ScrutinsANSyncStats = {
    scrutinsProcessed: 0,
    scrutinsCreated: 0,
    scrutinsUpdated: 0,
    scrutinsSkipped: 0,
    votesCreated: 0,
    votesSkipped: 0,
    errors: [],
    politiciansNotFound: new Set<string>(),
  };

  // Keep the additive metadata backfill independent from the regular vote
  // archive state. Marking the latter from this mode could make a subsequent
  // normal sync skip new nominative votes.
  const SOURCE_KEY = anArchiveSourceKey(legislature, {
    officialGroupsOnly,
    partial: todayOnly || sinceDays !== undefined,
  });

  const tempDir = mkdtempSync(path.join(tmpdir(), TEMP_DIR_PREFIX));

  try {
    // Step 1: Download ZIP (with ETag for conditional download)
    log.info("Downloading scrutins ZIP from data.assemblee-nationale.fr...");
    const zipUrl = ZIP_URL_TEMPLATE.replace("{leg}", String(legislature));
    const zipPath = path.join(tempDir, "scrutins.zip");

    // Check ETag from previous sync
    // The separate metadata-only source key prevents it from inheriting the
    // regular vote sync's ETag/hash state. `--force` remains available when an
    // already completed backfill must be replayed for newly imported rows.
    // The operator-only metadata mode always reads the archive: a prior run
    // may have filled the archive cache while some database rows were absent.
    const bypassArchiveCache = force || officialGroupsOnly;
    const prevState = bypassArchiveCache ? null : await syncMetadata.get(SOURCE_KEY);
    const downloadResult = await downloadFile(
      zipUrl,
      zipPath,
      bypassArchiveCache ? null : prevState?.etag
    );

    if (downloadResult.notModified) {
      log.info("✓ ZIP not modified (HTTP 304), skipping sync");
      if (!dryRun) {
        await syncMetadata.markCompleted(SOURCE_KEY, { etag: downloadResult.etag });
      }
      return stats;
    }

    // Verify content hash (fallback if ETag not supported)
    const zipHash = await hashFile(zipPath);
    if (!bypassArchiveCache && prevState?.contentHash === zipHash) {
      log.info("✓ ZIP content identical (hash match), skipping sync");
      if (!dryRun) {
        await syncMetadata.markCompleted(SOURCE_KEY, {
          contentHash: zipHash,
          etag: downloadResult.etag,
        });
      }
      return stats;
    }

    log.info("✓ Downloaded ZIP file");
    const sourceFetchedAt = new Date();

    // Step 2: Extract ZIP
    log.info("Extracting ZIP...");
    const jsonDir = path.join(tempDir, "json");
    mkdirSync(jsonDir, { recursive: true });
    extractZip(zipPath, tempDir);
    log.info("✓ Extracted ZIP file");

    // Step 3: List JSON files
    const jsonFiles = readdirSync(jsonDir).filter((f) => f.endsWith(".json"));
    const total = jsonFiles.length;
    log.info(
      `Found ${total} scrutins to process${todayOnly ? " (filtering for today only)" : ""}\n`
    );

    // Step 4: Build acteur map
    const acteurToId = officialGroupsOnly
      ? new Map<string, string>()
      : await (async () => {
          log.info("Building acteur ID to politician map...");
          const map = await buildActeurToIdMap();
          log.info(`✓ Found ${map.size} deputies with AN IDs in database\n`);
          return map;
        })();

    // Step 5: Process each scrutin
    const progress = new ProgressTracker({
      total,
      label: "Scrutins",
      logInterval: 100,
    });

    for (let i = 0; i < jsonFiles.length; i++) {
      const file = jsonFiles[i];

      try {
        const filePath = path.join(jsonDir, file!);
        const content = readFileSync(filePath, "utf-8");
        const data = safeJsonParseOrThrow<ANScrutin>(content);
        const s = data.scrutin;

        // The archive also holds Congrès votes (VTCGR…). They are not Assemblée
        // scrutins, and their `numero` collides with an AN scrutin's.
        if (!AN_SCRUTIN_UID.test(s.uid)) {
          stats.scrutinsSkipped++;
          progress.tick();
          continue;
        }

        // Filter by today's date if --today flag is set
        if (todayOnly) {
          const today = new Date().toISOString().split("T")[0];
          if (s.dateScrutin !== today) {
            stats.scrutinsSkipped++;
            progress.tick();
            continue;
          }
        }

        if (sinceDays !== undefined && !isWithinLastDays(s.dateScrutin, sinceDays)) {
          stats.scrutinsSkipped++;
          progress.tick();
          continue;
        }

        const externalId = s.uid;
        const votingDate = new Date(s.dateScrutin);
        const votesFor = parseInt(s.syntheseVote?.decompte?.pour || "0", 10);
        const votesAgainst = parseInt(s.syntheseVote?.decompte?.contre || "0", 10);
        const votesAbstain = parseInt(s.syntheseVote?.decompte?.abstentions || "0", 10);

        // Extract scrutin number from UID (e.g., VTANR5L17V5283 -> 5283)
        const scrutinNumber = s.numero || s.uid.replace(/^VTANR5L\d+V/, "");
        const sourceUrl = `https://www.assemblee-nationale.fr/dyn/${legislature}/scrutins/${scrutinNumber}`;
        // A metadata-only backfill must never touch nominative votes. Avoid
        // parsing that section entirely in this mode to make that contract
        // explicit and keep the backfill cheap.
        const individualVotes = officialGroupsOnly ? [] : extractVotes(data);
        const officialDossierRef = readOfficialDossierRef(s);
        const officialDossierTitle = readOfficialDossierTitle(s);
        const officialMetadata: OfficialVoteMetadata = {
          ...(s.seanceRef !== undefined ? { officialSeanceRef: s.seanceRef?.trim() || null } : {}),
          ...(officialDossierRef !== undefined ? { officialDossierRef } : {}),
          ...(officialDossierTitle !== undefined ? { officialDossierTitle } : {}),
          codeTypeVote: s.typeVote?.codeTypeVote?.trim() || null,
          libelleTypeVote: s.typeVote?.libelleTypeVote?.trim() || null,
        };
        const officialGroupSnapshot = officialGroupsOnly
          ? buildOfficialGroupSnapshot(
              data,
              createHash("sha256").update(content).digest("hex"),
              zipUrl,
              sourceFetchedAt
            )
          : null;

        if (!dryRun) {
          // Metadata-only mode is intentionally limited to rows already in
          // Poligraph. It fills the additive official snapshot and never
          // creates a scrutin or rewrites its individual votes.
          const existing = await db.scrutin.findUnique({
            where: { externalId },
          });

          if (officialGroupsOnly) {
            if (!existing) {
              stats.scrutinsSkipped++;
            } else {
              const changed = await persistOfficialGroupSnapshot(
                existing,
                officialGroupSnapshot!,
                officialMetadata,
                force
              );
              if (changed) stats.scrutinsUpdated++;
              else stats.scrutinsSkipped++;
            }
          } else {
            // Upsert scrutin

            const scrutinData = {
              externalId,
              ...(officialMetadata.officialSeanceRef !== undefined
                ? { officialSeanceRef: officialMetadata.officialSeanceRef }
                : {}),
              title: s.titre,
              description: null,
              votingDate,
              sequence: scrutinSequence(externalId),
              legislature: parseInt(s.legislature, 10),
              votesFor,
              votesAgainst,
              votesAbstain,
              result: parseVotingResult(s.sort?.code || "rejeté"),
              sourceUrl,
              type: classifyScrutinTitle(s.titre),
              ...(officialMetadata.officialDossierRef !== undefined
                ? { officialDossierRef: officialMetadata.officialDossierRef }
                : {}),
              ...(officialMetadata.officialDossierTitle !== undefined
                ? { officialDossierTitle: officialMetadata.officialDossierTitle }
                : {}),
              codeTypeVote: s.typeVote?.codeTypeVote?.trim() || null,
              libelleTypeVote: s.typeVote?.libelleTypeVote?.trim() || null,
            };

            let scrutin;
            if (existing) {
              const updateData: typeof scrutinData & { slug?: string } = { ...scrutinData };
              if (!existing.slug) {
                updateData.slug = await generateUniqueScrutinSlug(externalId, votingDate, s.titre);
              }
              scrutin = await db.scrutin.update({
                where: { id: existing.id },
                data: updateData,
              });
              stats.scrutinsUpdated++;
            } else {
              const slug = await generateUniqueScrutinSlug(externalId, votingDate, s.titre);
              scrutin = await db.scrutin.create({
                data: { ...scrutinData, slug },
              });
              stats.scrutinsCreated++;
            }

            // Process votes
            const votesToCreate: { politicianId: string; position: VotePosition }[] = [];

            for (const vote of individualVotes) {
              const politicianId = acteurToId.get(vote.acteurRef);
              if (politicianId) {
                votesToCreate.push({
                  politicianId,
                  position: vote.position,
                });
              } else {
                stats.politiciansNotFound.add(vote.acteurRef);
              }
            }

            // Check votes hash to skip unchanged scrutins
            if (votesToCreate.length > 0) {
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

                await db.scrutin.update({
                  where: { id: scrutin.id },
                  data: { votesHash: newHash },
                });

                await computeGroupPositionsForScrutin(scrutin.id);
                stats.votesCreated += votesToCreate.length;
              }
            }
          }
        } else {
          // Dry run: just count
          if (officialGroupsOnly) {
            // Reads are allowed in dry-run mode so the report can state how
            // many existing rows would be refreshed. No model is mutated.
            const existing = await db.scrutin.findUnique({ where: { externalId } });
            if (!existing) {
              stats.scrutinsSkipped++;
            } else {
              const changes = getOfficialGroupSnapshotChanges(
                existing,
                officialGroupSnapshot!,
                officialMetadata,
                force
              );
              if (changes.countsChanged || changes.sourceChanged || changes.metadataChanged) {
                stats.scrutinsUpdated++;
              } else {
                stats.scrutinsSkipped++;
              }
            }
          } else {
            if (individualVotes.length > 0) {
              for (const vote of individualVotes) {
                if (!acteurToId.has(vote.acteurRef)) {
                  stats.politiciansNotFound.add(vote.acteurRef);
                }
              }
            }
            stats.scrutinsCreated++;
            stats.votesCreated += individualVotes.filter((v) => acteurToId.has(v.acteurRef)).length;
          }
        }

        stats.scrutinsProcessed++;
      } catch (err) {
        stats.errors.push(`${file}: ${err instanceof Error ? err.message : String(err)}`);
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

    // Track sync metadata
    if (!dryRun && (!officialGroupsOnly || stats.errors.length === 0)) {
      await syncMetadata.markCompleted(SOURCE_KEY, {
        etag: downloadResult.etag,
        contentHash: zipHash,
        itemCount: stats.scrutinsProcessed,
      });
    }
  } catch (err) {
    stats.errors.push(`Fatal error: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }

  return stats;
}

/**
 * Get statistics for AN votes in the database
 */
export async function getScrutinsANStats(): Promise<{
  scrutinsCount: number;
  votesCount: number;
  legislatures: Array<{ legislature: number; count: number }>;
}> {
  const scrutinsCount = await db.scrutin.count({
    where: { externalId: { startsWith: "VTANR" } },
  });
  const votesCount = await db.vote.count({
    where: { scrutin: { externalId: { startsWith: "VTANR" } } },
  });
  const legislatures = await db.scrutin.groupBy({
    by: ["legislature"],
    _count: true,
    orderBy: { legislature: "desc" },
    where: { externalId: { startsWith: "VTANR" } },
  });

  return {
    scrutinsCount,
    votesCount,
    legislatures: legislatures.map((l) => ({
      legislature: l.legislature ?? 0,
      count: l._count,
    })),
  };
}
