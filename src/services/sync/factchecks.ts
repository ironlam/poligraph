/**
 * Fact-check sync service.
 *
 * Searches for fact-checked claims about French politicians using the
 * Google Fact Check Tools API (ClaimReview standard).
 */

import { db } from "@/lib/db";
import {
  classifyFactCheckTheme,
  type FactCheckThemeInput,
  type ThemeCategoryValue,
} from "@/services/classify-theme";
import { DataSource } from "@/generated/prisma";
import {
  searchClaims,
  mapTextualRating,
  fetchPageTitle,
  type FactCheckClaim,
  type FactCheckClaimReview,
} from "@/lib/api";
import { FACTCHECK_RATE_LIMIT_MS } from "@/config/rate-limits";
import {
  normalizeText,
  buildPoliticianIndex,
  findMentions,
  type NameMention,
  type PoliticianName,
} from "@/lib/name-matching";
import {
  isDirectPoliticianClaim,
  canonicalizeFactCheckSource,
  FACTCHECK_ALLOWED_SOURCES,
} from "@/config/labels";
import { generateDateSlug, generateUniqueSlug, sleep } from "@/lib/utils";
import { loadMentionBlocklist, type MentionBlocklist } from "@/lib/identity/mention-blocklist";
import { syncMetadata } from "@/lib/sync";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";
import { SITE_HOSTNAME } from "@/config/site";
import { PUBLIC_TRACKED_PRESIDENTIAL_CANDIDACY_WHERE } from "@/lib/data/presidential-candidacy-policy";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { getElectionIdBySlug } from "@/lib/elections/election-id";
import { isPendingVerdict } from "@/lib/factchecks/pending-verdict";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("factchecks");

type SearchTarget = { id: string; fullName: string; maxAgeDays?: number };

/**
 * Hosts serving our own pages. The production domain is listed literally
 * because SITE_HOSTNAME follows NEXT_PUBLIC_SITE_URL, which is localhost when
 * the sync is run from a laptop.
 */
const OWN_SITE_HOSTNAMES = ["poligraph.fr", SITE_HOSTNAME];

/**
 * Whether a review URL points at our own site (or a subdomain of it). Google
 * indexes the ClaimReview JSON-LD of our fact-check pages and hands them back
 * as if Poligraph were the fact-checker; importing them only duplicates the
 * outlet's review. An unparseable URL is not ours.
 */
export function isOwnSiteUrl(url: string): boolean {
  let hostname: string;
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return OWN_SITE_HOSTNAMES.some((own) => hostname === own || hostname.endsWith(`.${own}`));
}

/**
 * Publishable when the publisher is on the allow-list, compared on the
 * canonical label so a case or word-order variant of an allowed outlet is not
 * mistaken for an unknown one.
 */
export function getPublicationStatusForSource(source: string): "PUBLISHED" | "DRAFT" {
  return FACTCHECK_ALLOWED_SOURCES.includes(canonicalizeFactCheckSource(source))
    ? "PUBLISHED"
    : "DRAFT";
}

/**
 * Status of a review as it is stored. A review without a textual verdict is never published by
 * the sync, whatever its publisher: it waits in the admin like an article read from a feed
 * (src/lib/factchecks/pending-verdict.ts).
 */
export function getPublicationStatusForReview(
  source: string,
  textualRating: string
): "PUBLISHED" | "DRAFT" {
  if (isPendingVerdict({ verdict: textualRating })) return "DRAFT";
  return getPublicationStatusForSource(source);
}

/**
 * What the API brings to a draft read from a newsroom's feed, which was stored without the
 * statement and the verdict: the fields the feed could not give, and the status the review
 * would have had if the API had been first. A status an admin already changed is left alone.
 */
export function completionOfPendingDraft(
  stored: { publicationStatus: string },
  claim: { text: string; claimant?: string; claimDate?: string },
  review: { textualRating: string; publisher: { name: string } }
) {
  const source = canonicalizeFactCheckSource(review.publisher.name);
  const fields = {
    claimText: claim.text,
    claimant: claim.claimant || null,
    verdict: review.textualRating,
    verdictRating: mapTextualRating(review.textualRating),
    claimDate: claim.claimDate ? new Date(claim.claimDate) : null,
  };
  if (stored.publicationStatus !== "DRAFT") return fields;
  return {
    ...fields,
    publicationStatus: getPublicationStatusForReview(source, review.textualRating),
  };
}

/**
 * How many politicians the default (cron) target list draws from, ranked by
 * prominence. 22 000+ hold a current mandate, nearly all of them local
 * councillors no fact-checker writes about, and the daily cron searches 50 per
 * run; walking the whole set would take five months per pass. Capping the pool
 * at the most prominent 1 200 keeps a full pass under ten days at the current
 * cadence (3 runs/day x --limit=50), which is the latency a new fact-check
 * about a rank-1000 politician waits before it is picked up.
 */
export const FACTCHECK_SEARCH_POOL_SIZE = 1200;

/**
 * Declared 2027 candidates are searched on every cron run, on top of the rotation. Most of them
 * hold no current mandate, so the pool never reaches them, and the ones it does reach come round
 * once every ten days during a campaign. Their search is limited to recent reviews: the older
 * stock was picked up long ago, or never will be by this query.
 */
export const CANDIDATE_SEARCH_MAX_AGE_DAYS = 30;

/**
 * Searched politicians, in order: the rotation window first, then each declared candidate it
 * did not already contain, flagged with the recent-only age limit.
 */
export function withDeclaredCandidates(
  window: Array<{ id: string; fullName: string }>,
  candidates: Array<{ id: string; fullName: string }>
): SearchTarget[] {
  const inWindow = new Set(window.map((t) => t.id));
  const seen = new Set<string>();
  const extra: SearchTarget[] = [];
  for (const c of candidates) {
    if (inWindow.has(c.id) || seen.has(c.id)) continue;
    seen.add(c.id);
    extra.push({ ...c, maxAgeDays: CANDIDATE_SEARCH_MAX_AGE_DAYS });
  }
  return [...window, ...extra];
}

/** Politicians holding a declared or official 2027 candidacy shown on the public hub. */
async function loadDeclaredCandidates(): Promise<Array<{ id: string; fullName: string }>> {
  const electionId = await getElectionIdBySlug(PRESIDENTIELLE_2027_SLUG);
  if (electionId === null) return [];
  const rows = await db.candidacy.findMany({
    where: {
      ...PUBLIC_TRACKED_PRESIDENTIAL_CANDIDACY_WHERE,
      electionId,
      status: { in: ["DECLARE", "OFFICIAL"] },
    },
    select: { politician: { select: { id: true, fullName: true } } },
    orderBy: { id: "asc" },
  });
  return rows.flatMap((r) => (r.politician ? [r.politician] : []));
}

/** SyncMetadata row holding where the last run stopped in that pool. */
const FACTCHECK_ROTATION_KEY = "factchecks:search-rotation";

/**
 * `count` items starting at `offset`, wrapping past the end of the list. The
 * rotation is what makes the pool reachable: without it every run searched the
 * same slice and the rest of the pool was never queried at all.
 */
export function rotateWindow<T>(items: T[], offset: number, count: number): T[] {
  if (items.length === 0) return [];
  const size = Math.min(count, items.length);
  const start = ((offset % items.length) + items.length) % items.length;
  return Array.from({ length: size }, (_, i) => items[(start + i) % items.length]!);
}

/** Stored offset, or 0 when absent or unreadable. */
async function readRotationOffset(): Promise<number> {
  const state = await syncMetadata.get(FACTCHECK_ROTATION_KEY);
  const stored = Number(state?.cursor);
  return Number.isInteger(stored) && stored >= 0 ? stored : 0;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FactcheckSyncOptions {
  dryRun?: boolean;
  force?: boolean;
  limit?: number;
  politician?: string;
  all?: boolean;
}

export interface FactcheckSyncStats {
  politiciansSearched: number;
  /** Size of the pool the searched politicians were drawn from. */
  searchPoolSize: number;
  /** Offset the run started at inside that pool (0 when not rotating). */
  rotationOffset: number;
  /** Declared candidates searched on top of the rotation window (cron runs only). */
  candidatesSearched: number;
  claimsFound: number;
  factChecksCreated: number;
  /** Reviews not created: already imported (by URL or by title) or lost to a concurrent write. */
  factChecksSkipped: number;
  /** Of the skipped reviews, those whose source URL is already stored. */
  skippedKnownUrl: number;
  /** Of the skipped reviews, those stored under another URL with the same title. */
  skippedKnownTitle: number;
  /** Of the created fact-checks, those left as drafts because the publisher is off the allow-list. */
  draftsCreated: number;
  /** Drafts read from a newsroom's feed that this run completed with the API's statement and verdict. */
  pendingCompleted: number;
  /** Reviews ignored because they point at our own fact-check pages. */
  ownSiteSkipped: number;
  mentionsCreated: number;
  mentionsBlocked: number;
  /** Matches dropped because several published politicians share the matched full name. */
  homonymsSkipped: number;
  /** New fact-checks given a theme, or classified as having none. */
  themesClassified: number;
  /** New fact-checks left unclassified (model failure or answer off the list), for the backfill. */
  themeErrors: number;
  apiErrors: number;
  errors: string[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Segments of /factchecks/ that are routes, not fact-checks: a fact-check slug equal to one of them
 * would be unreachable. A title with no date ("Politique") could produce one.
 */
export const RESERVED_FACTCHECK_SLUGS: ReadonlySet<string> = new Set(["politique"]);

async function generateUniqueFactCheckSlug(date: Date | null, title: string): Promise<string> {
  const baseSlug = generateDateSlug(date, title);
  return generateUniqueSlug(
    baseSlug,
    async (s) =>
      RESERVED_FACTCHECK_SLUGS.has(s) ||
      Boolean(await db.factCheck.findUnique({ where: { slug: s } }))
  );
}

/**
 * Theme fields of a fact-check created by the sync. A failure or an answer off the list leaves the
 * fact-check unclassified (no `themeClassifiedAt`): the backfill script picks it up later, and the
 * sync never stops on a classification. The forced rewrite never calls this, so a theme validated
 * in the admin is never overwritten.
 */
export async function classifyNewFactCheck(
  input: FactCheckThemeInput,
  stats: Pick<FactcheckSyncStats, "themesClassified" | "themeErrors">
): Promise<{ theme?: ThemeCategoryValue | null; themeClassifiedAt?: Date }> {
  try {
    const result = await classifyFactCheckTheme(input);
    if (result.status === "invalid") {
      stats.themeErrors++;
      return {};
    }
    stats.themesClassified++;
    return {
      theme: result.status === "theme" ? result.theme : null,
      themeClassifiedAt: new Date(),
    };
  } catch (error) {
    log.warn(`[factchecks] theme classification failed: ${error}`);
    stats.themeErrors++;
    return {};
  }
}

type MentionMatch = { politicianId: string; matchedName: string };

/**
 * Several published politicians can answer to the same name: two homonyms on a full name (a
 * minister and a village mayor), or every politician sharing a last name when the match was on the
 * last name alone (one fact-check naming "Leclerc" used to link all twenty-two published Leclerc).
 * A name match cannot tell them apart. Among matches sharing a normalized matched name, keep only
 * the politician the search was run for, when it is one of them; otherwise drop the whole group. A
 * missing link is fixable in the admin; a fact-check attributed to the wrong person is a false
 * statement about them.
 */
export function keepOneHomonym<M extends MentionMatch>(
  matches: M[],
  preferredId: string
): { kept: M[]; skipped: number } {
  const byName = new Map<string, M[]>();
  for (const match of matches) {
    const name = normalizeText(match.matchedName);
    byName.set(name, [...(byName.get(name) ?? []), match]);
  }
  const kept: M[] = [];
  let skipped = 0;
  for (const group of byName.values()) {
    if (group.length === 1) {
      kept.push(group[0]!);
      continue;
    }
    const preferred = group.find((m) => m.politicianId === preferredId);
    if (preferred) kept.push(preferred);
    skipped += preferred ? group.length - 1 : group.length;
  }
  return { kept, skipped };
}

/**
 * Given a claimant string, return the set of politician IDs that match it.
 * Uses fullNameOnly mode to avoid false positives on short claimant strings
 * (e.g. "Olivier Véran" should NOT match Philippe Olivier).
 */
function computeClaimantIds(
  claimant: string | null | undefined,
  allPoliticians: PoliticianName[],
  blocklist: MentionBlocklist,
  targetId: string
): { ids: Set<string>; homonymsSkipped: number } {
  if (!claimant || !isDirectPoliticianClaim(claimant))
    return { ids: new Set(), homonymsSkipped: 0 };
  const matches = findMentions(claimant, allPoliticians, { fullNameOnly: true }).filter(
    (m) => !blocklist.isBlocked(m.matchedName, m.politicianId)
  );
  const { kept, skipped } = keepOneHomonym(matches, targetId);
  return { ids: new Set(kept.map((m) => m.politicianId)), homonymsSkipped: skipped };
}

type StoredMention = { id: string; politicianId: string; isClaimant: boolean };
type WantedMention = {
  politicianId: string;
  matchedName: string;
  fullNameMatch: boolean;
  isClaimant: boolean;
};

/**
 * What a `--force` rewrite does to a fact-check's stored mentions. A mention an admin created or
 * edited (it has an AuditLog row) is left exactly as it is, whether or not this run matched it.
 * Any other stored mention is kept with a recomputed `isClaimant` when the run matched it again,
 * and deleted when it did not. Rows are updated in place, so their ids, which the AuditLog points
 * at, survive the rewrite.
 */
export function planForcedMentions(
  stored: StoredMention[],
  wanted: WantedMention[],
  manuallyEditedIds: Set<string>
): {
  deleteIds: string[];
  updates: { id: string; isClaimant: boolean }[];
  creates: WantedMention[];
} {
  const wantedByPolitician = new Map(wanted.map((w) => [w.politicianId, w]));
  const storedPoliticians = new Set(stored.map((m) => m.politicianId));
  const deleteIds: string[] = [];
  const updates: { id: string; isClaimant: boolean }[] = [];
  for (const mention of stored) {
    if (manuallyEditedIds.has(mention.id)) continue;
    const want = wantedByPolitician.get(mention.politicianId);
    if (!want) deleteIds.push(mention.id);
    else if (want.isClaimant !== mention.isClaimant)
      updates.push({ id: mention.id, isClaimant: want.isClaimant });
  }
  const creates = wanted.filter((w) => !storedPoliticians.has(w.politicianId));
  return { deleteIds, updates, creates };
}

/** Mentions an admin created or edited: the admin routes write an AuditLog row for each. */
async function loadManuallyEditedMentionIds(
  client: Pick<typeof db, "auditLog">,
  ids: string[]
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await client.auditLog.findMany({
    where: { entityType: "FactCheckMention", entityId: { in: ids } },
    select: { entityId: true },
  });
  return new Set(rows.map((r) => r.entityId));
}

// ---------------------------------------------------------------------------
// Main service
// ---------------------------------------------------------------------------

export async function syncFactchecks(
  options: FactcheckSyncOptions = {}
): Promise<FactcheckSyncStats> {
  const {
    dryRun = false,
    force = false,
    limit,
    politician: politicianFilter,
    all = false,
  } = options;

  const stats: FactcheckSyncStats = {
    politiciansSearched: 0,
    searchPoolSize: 0,
    rotationOffset: 0,
    candidatesSearched: 0,
    claimsFound: 0,
    factChecksCreated: 0,
    factChecksSkipped: 0,
    skippedKnownUrl: 0,
    skippedKnownTitle: 0,
    draftsCreated: 0,
    pendingCompleted: 0,
    ownSiteSkipped: 0,
    mentionsCreated: 0,
    mentionsBlocked: 0,
    homonymsSkipped: 0,
    themesClassified: 0,
    themeErrors: 0,
    apiErrors: 0,
    errors: [],
  };

  /** Fact-checks written by this run, for one profile recompute request at the end. */
  const writtenFactCheckIds = new Set<string>();
  /** Politicians a `--force` rewrite may have dropped from a fact-check's mentions. */
  const previouslyMentionedIds = new Set<string>();

  // Build politician index + blocklist for mention matching
  const allPoliticians = await buildPoliticianIndex();
  const blocklist = await loadMentionBlocklist(DataSource.FACTCHECK);

  // Determine which politicians to search
  let searchTargets: SearchTarget[];
  /** Only the default (cron) target list walks the pool across runs. */
  let rotates = false;
  let nextRotationOffset: number | null = null;

  if (politicianFilter) {
    const normalized = normalizeText(politicianFilter);
    searchTargets = allPoliticians
      .filter(
        (p) =>
          p.normalizedFullName.includes(normalized) || p.normalizedLastName.includes(normalized)
      )
      .map((p) => ({ id: p.id, fullName: p.fullName }));

    if (searchTargets.length === 0) {
      return stats;
    }
  } else if (all) {
    // Same population as buildPoliticianIndex (published politicians), but
    // prominence-ranked so that a --limit here takes the politicians most
    // likely to be fact-checked rather than an arbitrary slice of 37 000 rows.
    const everyone = await db.politician.findMany({
      where: { publicationStatus: "PUBLISHED" },
      select: { id: true, fullName: true },
      orderBy: [{ prominenceScore: "desc" }, { id: "asc" }],
    });
    searchTargets = everyone;
  } else {
    // Default: politicians holding a current mandate, most prominent first,
    // capped at FACTCHECK_SEARCH_POOL_SIZE. The order is the whole of the
    // coverage decision — this query used to have none, so the cron's 50 came
    // out in whatever physical order the table happened to be in, and
    // recalculate-prominence rewrites every row three times a day, which
    // reshuffles it. Coverage was 0.2% of the corpus, re-drawn at random.
    const pool = await db.politician.findMany({
      where: { mandates: { some: { isCurrent: true } } },
      select: { id: true, fullName: true },
      orderBy: [{ prominenceScore: "desc" }, { id: "asc" }],
      take: FACTCHECK_SEARCH_POOL_SIZE,
    });
    searchTargets = pool;
    rotates = true;
  }

  stats.searchPoolSize = searchTargets.length;

  if (limit) {
    if (rotates) {
      // Resume where the previous run stopped so successive runs walk the pool
      // instead of re-querying its head forever.
      stats.rotationOffset = (await readRotationOffset()) % Math.max(searchTargets.length, 1);
      nextRotationOffset = (stats.rotationOffset + limit) % Math.max(searchTargets.length, 1);
      searchTargets = rotateWindow(searchTargets, stats.rotationOffset, limit);
    } else {
      searchTargets = searchTargets.slice(0, limit);
    }
  }

  if (rotates) {
    const windowSize = searchTargets.length;
    searchTargets = withDeclaredCandidates(searchTargets, await loadDeclaredCandidates());
    stats.candidatesSearched = searchTargets.length - windowSize;
  }

  /**
   * Politicians a review is linked to, and which of them made the statement. Names are searched
   * in the claim, the title and the claimant; a blocked pair or an undecidable homonym is left
   * out, and the searched politician is linked when nobody else matched.
   */
  function resolveMentions(
    claim: FactCheckClaim,
    review: FactCheckClaimReview,
    target: SearchTarget
  ): { mentions: NameMention[]; claimantIds: Set<string> } {
    const searchText = `${claim.text} ${review.title} ${claim.claimant || ""}`;
    const unblocked = findMentions(searchText, allPoliticians).filter((m) => {
      if (blocklist.isBlocked(m.matchedName, m.politicianId)) {
        stats.mentionsBlocked++;
        return false;
      }
      return true;
    });
    const { kept: mentions, skipped: mentionHomonyms } = keepOneHomonym(unblocked, target.id);
    stats.homonymsSkipped += mentionHomonyms;

    if (mentions.length === 0) {
      mentions.push({ politicianId: target.id, matchedName: target.fullName, fullNameMatch: true });
    }

    const claimants = computeClaimantIds(claim.claimant, allPoliticians, blocklist, target.id);
    stats.homonymsSkipped += claimants.homonymsSkipped;
    return { mentions, claimantIds: claimants.ids };
  }

  /**
   * Completes a stored draft that still waits for its verdict (read from a newsroom's feed) with
   * what the API returned for the same article. Returns false when the stored row is not such a
   * draft, or when the review itself carries no verdict: the caller then counts it as known.
   *
   * The feed only named the politicians of its title and summary. The claim may name others, the
   * claimant first: they are linked here, since later runs skip the completed row. Mentions
   * already stored are kept, an admin may have set them.
   */
  async function completePending(
    stored: { id: string; verdict: string; publicationStatus: string },
    claim: FactCheckClaim,
    review: FactCheckClaimReview,
    target: SearchTarget
  ): Promise<boolean> {
    if (!isPendingVerdict(stored) || isPendingVerdict({ verdict: review.textualRating })) {
      return false;
    }
    stats.pendingCompleted++;
    if (dryRun) return true;
    const { mentions, claimantIds } = resolveMentions(claim, review, target);
    await db.$transaction(async (tx) => {
      await tx.factCheck.update({
        where: { id: stored.id },
        data: completionOfPendingDraft(stored, claim, review),
      });
      const linked = await tx.factCheckMention.findMany({
        where: { factCheckId: stored.id },
        select: { politicianId: true },
      });
      const linkedIds = new Set(linked.map((m) => m.politicianId));
      const missing = mentions.filter((m) => !linkedIds.has(m.politicianId));
      if (missing.length > 0) {
        await tx.factCheckMention.createMany({
          data: missing.map((m) => ({
            factCheckId: stored.id,
            politicianId: m.politicianId,
            matchedName: m.matchedName,
            fullNameMatch: m.fullNameMatch,
            isClaimant: claimantIds.has(m.politicianId),
          })),
          skipDuplicates: true,
        });
        stats.mentionsCreated += missing.length;
      }
      await tx.factCheckMention.updateMany({
        where: { factCheckId: stored.id, politicianId: { in: [...claimantIds] } },
        data: { isClaimant: true },
      });
    });
    writtenFactCheckIds.add(stored.id);
    return true;
  }

  for (const target of searchTargets) {
    stats.politiciansSearched++;

    try {
      const claims = await searchClaims(
        target.fullName,
        target.maxAgeDays !== undefined ? { maxAgeDays: target.maxAgeDays } : undefined
      );
      stats.claimsFound += claims.length;

      for (const claim of claims) {
        for (const review of claim.claimReview) {
          if (isOwnSiteUrl(review.url)) {
            stats.ownSiteSkipped++;
            continue;
          }

          // Check if already exists by URL. A draft read from a feed and still waiting for its
          // verdict is completed, forced run or not: a forced rewrite would fill its fields and
          // leave it a draft that no queue shows any more.
          const existing = await db.factCheck.findUnique({
            where: { sourceUrl: review.url },
            select: { id: true, verdict: true, publicationStatus: true },
          });
          if (existing && (await completePending(existing, claim, review, target))) continue;
          if (existing && !force) {
            stats.factChecksSkipped++;
            stats.skippedKnownUrl++;
            continue;
          }

          const { mentions, claimantIds } = resolveMentions(claim, review, target);

          const verdictRating = mapTextualRating(review.textualRating);
          const reviewDate = review.reviewDate ? new Date(review.reviewDate) : new Date();
          // Fold the publisher name onto its canonical label before it is
          // stored: the public listing and the source facet both match on the
          // exact string, so a variant spelling would be invisible on one and
          // a duplicate entry on the other.
          const source = canonicalizeFactCheckSource(review.publisher.name);

          // Fetch full title from source page when Google API truncates it
          let title = review.title;
          if (title.endsWith("...") || title.endsWith("…")) {
            title = await fetchPageTitle(review.url, title);
          }

          // Check for existing fact-check with same title (catch URL variants)
          if (!force) {
            const existingByTitle = await db.factCheck.findFirst({
              where: { title: { equals: title, mode: "insensitive" } },
            });
            if (existingByTitle) {
              if (await completePending(existingByTitle, claim, review, target)) continue;
              // Merge mentions if needed
              if (!dryRun) {
                for (const m of mentions) {
                  const mentionExists = await db.factCheckMention.findUnique({
                    where: {
                      factCheckId_politicianId: {
                        factCheckId: existingByTitle.id,
                        politicianId: m.politicianId,
                      },
                    },
                  });
                  if (!mentionExists) {
                    await db.factCheckMention.create({
                      data: {
                        factCheckId: existingByTitle.id,
                        politicianId: m.politicianId,
                        matchedName: m.matchedName,
                        fullNameMatch: m.fullNameMatch,
                        isClaimant: claimantIds.has(m.politicianId),
                      },
                    });
                    writtenFactCheckIds.add(existingByTitle.id);
                  }
                }
              }
              stats.factChecksSkipped++;
              stats.skippedKnownTitle++;
              continue;
            }
          }

          // A forced run rewrites rows that already exist: only a row it inserts is a new draft.
          const isNewDraft =
            getPublicationStatusForReview(source, review.textualRating) === "DRAFT" &&
            (!force ||
              (await db.factCheck.findUnique({
                where: { sourceUrl: review.url },
                select: { id: true },
              })) === null);

          if (dryRun) {
            stats.factChecksCreated++;
            if (isNewDraft) stats.draftsCreated++;
            stats.mentionsCreated += mentions.length;
          } else {
            try {
              if (force) {
                // Mentions are reconciled one by one rather than replaced wholesale: replacing
                // them erased every admin correction on each forced run. The upsert and the
                // reconciliation share one transaction, as the former nested upsert was atomic:
                // a failure leaves the fact-check and its mentions as they were.
                const fields = {
                  claimText: claim.text,
                  claimant: claim.claimant || null,
                  title,
                  verdict: review.textualRating,
                  verdictRating,
                  source,
                  publishedAt: reviewDate,
                  claimDate: claim.claimDate ? new Date(claim.claimDate) : null,
                  languageCode: review.languageCode || null,
                };
                const slug = await generateUniqueFactCheckSlug(reviewDate, title);
                const { written, previous } = await db.$transaction(async (tx) => {
                  const previous = await tx.factCheckMention.findMany({
                    where: { factCheck: { sourceUrl: review.url } },
                    select: { id: true, politicianId: true, isClaimant: true },
                  });
                  const manuallyEdited = await loadManuallyEditedMentionIds(
                    tx,
                    previous.map((m) => m.id)
                  );
                  const written = await tx.factCheck.upsert({
                    where: { sourceUrl: review.url },
                    update: fields,
                    create: {
                      ...fields,
                      slug,
                      sourceUrl: review.url,
                      publicationStatus: getPublicationStatusForReview(
                        source,
                        review.textualRating
                      ),
                    },
                    select: { id: true },
                  });
                  const plan = planForcedMentions(
                    previous,
                    mentions.map((m) => ({
                      politicianId: m.politicianId,
                      matchedName: m.matchedName,
                      fullNameMatch: m.fullNameMatch,
                      isClaimant: claimantIds.has(m.politicianId),
                    })),
                    manuallyEdited
                  );
                  if (plan.deleteIds.length > 0) {
                    await tx.factCheckMention.deleteMany({ where: { id: { in: plan.deleteIds } } });
                  }
                  for (const update of plan.updates) {
                    await tx.factCheckMention.update({
                      where: { id: update.id },
                      data: { isClaimant: update.isClaimant },
                    });
                  }
                  for (const create of plan.creates) {
                    await tx.factCheckMention.create({
                      data: { factCheckId: written.id, ...create },
                    });
                  }
                  return { written, previous };
                });
                writtenFactCheckIds.add(written.id);
                // A politician dropped from the mentions still shows the fact-check on a stored
                // profile, so it is recomputed too.
                for (const m of previous) previouslyMentionedIds.add(m.politicianId);
              } else {
                // Only allowed sources are classified (AGENTS.md): the others stay drafts.
                const themeFields =
                  getPublicationStatusForReview(source, review.textualRating) === "PUBLISHED"
                    ? await classifyNewFactCheck(
                        { title, claimText: claim.text, verdict: review.textualRating },
                        stats
                      )
                    : {};
                const written = await db.factCheck.create({
                  data: {
                    ...themeFields,
                    slug: await generateUniqueFactCheckSlug(reviewDate, title),
                    claimText: claim.text,
                    claimant: claim.claimant || null,
                    title,
                    verdict: review.textualRating,
                    verdictRating,
                    source,
                    sourceUrl: review.url,
                    publishedAt: reviewDate,
                    claimDate: claim.claimDate ? new Date(claim.claimDate) : null,
                    languageCode: review.languageCode || null,
                    publicationStatus: getPublicationStatusForReview(source, review.textualRating),
                    mentions: {
                      create: mentions.map((m) => ({
                        politicianId: m.politicianId,
                        matchedName: m.matchedName,
                        fullNameMatch: m.fullNameMatch,
                        isClaimant: claimantIds.has(m.politicianId),
                      })),
                    },
                  },
                  select: { id: true },
                });
                writtenFactCheckIds.add(written.id);
              }

              stats.factChecksCreated++;
              if (isNewDraft) stats.draftsCreated++;
              stats.mentionsCreated += mentions.length;
            } catch (error) {
              if (error instanceof Error && error.message.includes("Unique constraint")) {
                stats.factChecksSkipped++;
              } else {
                throw error;
              }
            }
          }
        }
      }
    } catch (error) {
      stats.apiErrors++;
      stats.errors.push(`Error searching "${target.fullName}": ${error}`);
    }

    // Rate limiting between politician searches
    await sleep(FACTCHECK_RATE_LIMIT_MS);
  }

  // Advance the cursor even when some searches errored: the slice was spent,
  // and replaying it would stall the rotation on whichever politician the API
  // is currently unhappy about. The next pass comes back round in a few days.
  if (nextRotationOffset !== null && !dryRun) {
    await syncMetadata.set(FACTCHECK_ROTATION_KEY, { cursor: String(nextRotationOffset) });
  }

  // A published fact-check shows on the profile of every politician it mentions. Resolved
  // after the writes, so the mentions this run added are included; the ones a `--force` rewrite
  // removed are passed along, as they no longer resolve from the fact-check.
  if (writtenFactCheckIds.size > 0) {
    await requestProfileRefresh(
      previouslyMentionedIds.size > 0
        ? { factCheckIds: [...writtenFactCheckIds], politicianIds: [...previouslyMentionedIds] }
        : { factCheckIds: [...writtenFactCheckIds] },
      "sync:factchecks"
    );
  }

  return stats;
}
