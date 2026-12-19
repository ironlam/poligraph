/**
 * Reconciliation service: links Scrutin → LegislativeDossier via shared session references.
 *
 * The AN open data has no direct scrutin→dossier FK. However:
 * - Dossier JSON contains nested `actesLegislatifs` with `reunionRef` (debate sessions)
 *   and `voteRefs` (authoritative anchor to a specific scrutin).
 * - Scrutin JSON contains `seanceRef` (the session where the vote occurred).
 *
 * This service downloads both ZIPs, builds the resolver maps (Task 2/3), then
 * computes a per-scrutin transition (NEW_LINK/REPOINT/CLEAR/KEEP/NOOP) and
 * returns it. This is self-healing: previously-wrong links (REPOINT) are
 * corrected, not just missing links (NEW_LINK) filled in. Plan-only: this
 * module writes nothing to dossierLegislatifId itself. The caller's Phase A
 * (repairScrutinDossier, see ./remediate) is the sole writer, atomically with
 * the title STALE transition.
 */

import * as fs from "fs";
import * as https from "https";
import { createWriteStream, mkdirSync, rmSync, readdirSync, readFileSync } from "fs";
import { extractZip } from "@/lib/parsing/unzip";
import { parseDossierJson, buildDossierMaps, type ParsedDossier, type ResolverMaps } from "./maps";
import { resolveScrutinDossier, titleScore } from "./resolve";
import { TITLE_MATCH_MIN_MARGIN, TITLE_MATCH_MIN_SCORE } from "./types";
import { classifyBudgetDossier, isCensure49_3Title } from "@/lib/budget/textes";
import { safeJsonParseOrThrow } from "@/lib/api/safe-json";
import type {
  ReconcileOptions,
  ReconciliationResult,
  ScrutinDossierTransition,
  Action,
} from "./types";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("reconcile-scrutin-dossier");

const LEGISLATURE = 17;
const TEMP_DIR = "/tmp/reconcile-scrutin-dossier";

const DOSSIER_ZIP_URL = `https://data.assemblee-nationale.fr/static/openData/repository/${LEGISLATURE}/loi/dossiers_legislatifs/Dossiers_Legislatifs.json.zip`;
const SCRUTIN_ZIP_URL = `https://data.assemblee-nationale.fr/static/openData/repository/${LEGISLATURE}/loi/scrutins/Scrutins.json.zip`;

// ---------------------------------------------------------------------------
// AN JSON types (minimal, just what we need)
// ---------------------------------------------------------------------------

interface ANScrutinMinimal {
  scrutin: {
    uid: string;
    seanceRef?: string | null;
    objet?: { dossierLegislatif?: { libelle?: string | null } | null } | null;
  };
}

// ---------------------------------------------------------------------------
// Download helpers (unchanged from the previous flat-file implementation)
// ---------------------------------------------------------------------------

function downloadFile(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    https
      .get({ hostname: urlObj.hostname, path: urlObj.pathname + urlObj.search }, (response) => {
        if (response.statusCode === 302 || response.statusCode === 301) {
          const redirectUrl = response.headers.location;
          if (redirectUrl) {
            downloadFile(redirectUrl, dest).then(resolve).catch(reject);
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
          resolve();
        });
      })
      .on("error", (err) => {
        if (fs.existsSync(dest)) fs.unlinkSync(dest);
        reject(err);
      });
  });
}

// ---------------------------------------------------------------------------
// Pure decision core (unit-tested without network or DB)
// ---------------------------------------------------------------------------

export interface ScrutinRow {
  scrutinId: string;
  externalId: string;
  seanceRef: string | null;
  title: string;
  previousDossierId: string | null;
  officialDossierRef?: string | null;
  /** Title the scrutin's own file gives to `officialDossierRef` (objet.dossierLegislatif.libelle). */
  officialDossierTitle?: string | null;
}

const ENGAGEMENT_RE = /^engagement de la responsabilité du gouvernement/i;
const BILL_RE = /^projet de loi/i;

/**
 * A 49-3 censure motion whose official dossier is an "engagement de la responsabilité" dossier
 * (never imported) belongs to the budget text that dossier's title names. The text must be the
 * only held dossier carrying that title, or nothing is returned: the motion stays unlinked.
 *
 * The AN publishes the vote before the engagement dossier: on 2026-12-19 the dossier file held
 * none of the four engagements of 16 and 18 December, while each scrutin file already named its
 * own. The title the scrutin carries is therefore read when the dossier file has none.
 */
export function budgetTextOfCensureMotion(
  title: string,
  officialDossierRef: string | null,
  maps: ResolverMaps,
  dossierIdByExt: Map<string, string>,
  officialDossierTitle: string | null = null
): string | null {
  if (!officialDossierRef || !isCensure49_3Title(title)) return null;
  const engagementTitle = maps.dossierTitles.get(officialDossierRef) ?? officialDossierTitle;
  if (!engagementTitle || !ENGAGEMENT_RE.test(engagementTitle)) return null;
  const kind = classifyBudgetDossier(engagementTitle);
  if (!kind) return null;
  const targets = [...maps.dossierTitles].filter(([ext, t]) => {
    if (!dossierIdByExt.has(ext) || !BILL_RE.test(t)) return false;
    const k = classifyBudgetDossier(t);
    return k?.texte === kind.texte && k.year === kind.year;
  });
  return targets.length === 1 ? targets[0]![0] : null;
}

/** Pure: turn resolver outcomes + current state + policy into transitions. */
export function computeTransitions(
  scrutins: ScrutinRow[],
  maps: ResolverMaps,
  dossierIdByExt: Map<string, string>,
  opts: ReconcileOptions
): ScrutinDossierTransition[] {
  const out: ScrutinDossierTransition[] = [];
  for (const s of scrutins) {
    const r = resolveScrutinDossier(
      { uid: s.externalId, seanceRef: s.seanceRef, title: s.title },
      maps
    );
    let resolvedExt = r.resolvedDossierExternalId;
    let resolution = r.resolution;

    // The title of a 49-3 censure motion names no text, so the sitting says nothing about it:
    // on 2026-12-18 the four motions on the budget shared theirs with the housing bill and were
    // linked to it. Only a voteRef or the engagement dossier may link such a motion.
    if (
      isCensure49_3Title(s.title) &&
      (resolution === "SINGLE_SESSION" || resolution === "TITLE_MATCH")
    ) {
      resolvedExt = null;
      resolution = "UNMATCHED";
    }

    // A 49-3 censure motion carries its voteRef in two dossiers: the text the
    // Government engaged its responsibility on, and an "engagement de la
    // responsabilité" dossier we never import. Only the first one is held.
    // Read on the resolver's own outcome: the candidates of a sitting match set aside just
    // above come from the sitting, not from a voteRef.
    if (r.resolution === "UNMATCHED" && r.candidateExternalIds.length > 1) {
      const held = r.candidateExternalIds.filter((ext) => dossierIdByExt.has(ext));
      if (held.length === 1) {
        resolvedExt = held[0]!;
        resolution = "VOTE_REF";
      }
    }

    // The AN's objet.dossierRef is wrong often enough (20 of 22 conflicts on
    // 2026-12-04) that it only wins when the scrutin's own title backs it.
    const official = s.officialDossierRef ?? null;
    if (official !== null && official !== resolvedExt && dossierIdByExt.has(official)) {
      const officialScore = titleScore(s.title, official, maps);
      // Without a winner (AMBIGUOUS), the official ref must still beat every
      // other candidate by the margin, not an implicit zero.
      const competitors = (resolvedExt ? [resolvedExt] : r.candidateExternalIds).filter(
        (ext) => ext !== official
      );
      const currentScore = competitors.reduce(
        (m, ext) => Math.max(m, titleScore(s.title, ext, maps)),
        0
      );
      if (
        officialScore >= TITLE_MATCH_MIN_SCORE &&
        officialScore - currentScore >= TITLE_MATCH_MIN_MARGIN
      ) {
        resolvedExt = official;
        resolution = "OFFICIAL_DOSSIER_REF";
      }
    }

    // The engagement dossier carries no voteRef: without this, the motion of a 49-3 on a
    // budget text stays unlinked. A voteRef to a held dossier still wins.
    if (!(resolution === "VOTE_REF" && resolvedExt && dossierIdByExt.has(resolvedExt))) {
      const budgetText = budgetTextOfCensureMotion(
        s.title,
        official,
        maps,
        dossierIdByExt,
        s.officialDossierTitle ?? null
      );
      if (budgetText) {
        resolvedExt = budgetText;
        resolution = "OFFICIAL_DOSSIER_REF";
      }
    }

    // Map external id -> DB id; absent-from-DB is treated as unresolved.
    const resolvedDossierId = resolvedExt ? (dossierIdByExt.get(resolvedExt) ?? null) : null;
    // A decisive answer naming a dossier we do not import (censure motion,
    // proposition de résolution, previous legislature) still proves the
    // current link wrong: those links come from the pre-#477 first-match on
    // the sitting.
    const contradicted =
      resolvedExt !== null &&
      resolvedDossierId === null &&
      (resolution === "VOTE_REF" || resolution === "TITLE_MATCH");

    let action: Action;
    let appliedDossierId: string | null;
    if (resolvedDossierId !== null) {
      if (s.previousDossierId === null) action = "NEW_LINK";
      else if (s.previousDossierId !== resolvedDossierId) action = "REPOINT";
      else action = "NOOP";
      appliedDossierId = resolvedDossierId;
    } else {
      if (s.previousDossierId !== null && contradicted) {
        action = "CLEAR";
        appliedDossierId = null;
      } else if (s.previousDossierId !== null && resolution === "AMBIGUOUS" && opts.applyClears) {
        action = "CLEAR";
        appliedDossierId = null;
      } else if (s.previousDossierId !== null) {
        action = "KEEP"; // never destructively clear on daily / non-ambiguous
        appliedDossierId = s.previousDossierId;
      } else {
        action = "NOOP";
        appliedDossierId = null;
      }
    }

    out.push({
      scrutinId: s.scrutinId,
      externalId: s.externalId,
      previousDossierId: s.previousDossierId,
      resolvedDossierId,
      resolution,
      appliedDossierId,
      action,
      bestScore: r.bestScore,
      margin: r.margin,
      candidateExternalIds: r.candidateExternalIds,
      candidateScores: r.candidateScores,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

export async function reconcileScrutinDossier(
  opts: ReconcileOptions
): Promise<ReconciliationResult> {
  // Imported lazily (not at module top-level) so this module stays importable
  // for the pure computeTransitions unit test without a DATABASE_URL.
  const { db } = await import("@/lib/db");

  // 1. Setup temp directory
  if (fs.existsSync(TEMP_DIR)) rmSync(TEMP_DIR, { recursive: true });
  mkdirSync(TEMP_DIR, { recursive: true });

  try {
    // 2. Download and extract dossier ZIP
    log.info("[reconcile] Downloading dossier ZIP...");
    const dossierZip = `${TEMP_DIR}/dossiers.zip`;
    await downloadFile(DOSSIER_ZIP_URL, dossierZip);
    extractZip(dossierZip, `${TEMP_DIR}/dossiers/`);

    // 3. Parse dossiers and build the resolver maps
    log.info("[reconcile] Parsing dossiers and building resolver maps...");
    const dossierDir = `${TEMP_DIR}/dossiers/json/dossierParlementaire`;
    if (!fs.existsSync(dossierDir)) {
      throw new Error("Cannot find dossier JSON files after extraction");
    }

    const dossierFiles = readdirSync(dossierDir).filter((f) => f.endsWith(".json"));
    const parsedDossiers: ParsedDossier[] = [];
    for (const file of dossierFiles) {
      try {
        const raw = safeJsonParseOrThrow(readFileSync(`${dossierDir}/${file}`, "utf-8"));
        const parsed = parseDossierJson(raw);
        if (parsed) parsedDossiers.push(parsed);
      } catch {
        // Skip malformed files
      }
    }
    const maps = buildDossierMaps(parsedDossiers);
    log.info(`[reconcile] Parsed ${parsedDossiers.length} dossiers`);

    // 4. Download and extract scrutin ZIP
    log.info("[reconcile] Downloading scrutin ZIP...");
    const scrutinZip = `${TEMP_DIR}/scrutins.zip`;
    await downloadFile(SCRUTIN_ZIP_URL, scrutinZip);
    extractZip(scrutinZip, `${TEMP_DIR}/scrutins/`);

    // 5. Build scrutinExternalId → seanceRef map from the AN scrutin ZIP
    log.info("[reconcile] Reading scrutin seanceRefs...");
    const seanceRefByExtId = new Map<string, string | null>();
    const dossierTitleByExtId = new Map<string, string>();
    const scrutinDir = `${TEMP_DIR}/scrutins/json`;
    const scrutinFiles = readdirSync(scrutinDir).filter((f) => f.endsWith(".json"));
    for (const file of scrutinFiles) {
      try {
        const raw = readFileSync(`${scrutinDir}/${file}`, "utf-8");
        const data = safeJsonParseOrThrow<ANScrutinMinimal>(raw);
        const uid = data.scrutin?.uid;
        if (!uid) continue;
        seanceRefByExtId.set(uid, data.scrutin?.seanceRef ?? null);
        const libelle = data.scrutin?.objet?.dossierLegislatif?.libelle?.trim();
        if (libelle) dossierTitleByExtId.set(uid, libelle);
      } catch {
        // Skip malformed files
      }
    }
    log.info(`[reconcile] Read ${seanceRefByExtId.size} scrutin seanceRefs`);

    // 6. Load DB mappings
    const dbDossiers = await db.legislativeDossier.findMany({
      select: { id: true, externalId: true },
    });
    const dossierIdByExt = new Map(dbDossiers.map((d) => [d.externalId, d.id]));

    // AN only: every source read here (dossier ZIP, vote refs, sitting refs) is the Assemblée's.
    // A Sénat scrutin gets its dossier from the link on its own senat.fr page, and a title match
    // computed from AN data must never repoint or clear it.
    const dbScrutins = await db.scrutin.findMany({
      where: { chamber: "AN" },
      select: {
        id: true,
        externalId: true,
        dossierLegislatifId: true,
        title: true,
        officialDossierRef: true,
      },
    });

    // 7. Build scrutin rows and compute transitions
    const rows: ScrutinRow[] = dbScrutins.map((s) => ({
      scrutinId: s.id,
      externalId: s.externalId,
      seanceRef: seanceRefByExtId.get(s.externalId) ?? null,
      title: s.title,
      previousDossierId: s.dossierLegislatifId,
      officialDossierRef: s.officialDossierRef,
      officialDossierTitle: dossierTitleByExtId.get(s.externalId) ?? null,
    }));

    const transitions = computeTransitions(rows, maps, dossierIdByExt, opts);
    const appliedTransitions = transitions.filter(
      (t) => t.action === "NEW_LINK" || t.action === "REPOINT" || t.action === "CLEAR"
    );

    log.info(
      `[reconcile] Evaluated ${transitions.length} scrutins, applied ${appliedTransitions.length} transitions`
    );

    return {
      evaluatedCount: transitions.length,
      decisions: transitions,
      appliedTransitions,
      repairRunId: opts.repairRunId,
    };
  } finally {
    // Cleanup
    if (fs.existsSync(TEMP_DIR)) {
      rmSync(TEMP_DIR, { recursive: true });
    }
  }
}
