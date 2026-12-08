/**
 * Fact-check feed sync: the second way in, for newsrooms whose verification articles do not
 * reach the Google Fact Check Tools API (no ClaimReview markup, or on part of the articles only).
 *
 * Reads the RSS feed of each desk of FACTCHECK_FEEDS and stores, as a draft, every article that
 * names a published politician. A feed gives a title, a link and a date, never the verified
 * statement nor the verdict: both stay empty until an admin copies them from the article
 * (/admin/factchecks/verdicts). Nothing this sync writes is public.
 */

import { db } from "@/lib/db";
import { DataSource } from "@/generated/prisma";
import { FACTCHECK_FEEDS, type FactCheckFeed } from "@/config/factcheck-feeds";
import { RSSClient, type RSSItem } from "@/lib/api/rss";
import {
  buildPoliticianIndex,
  findMentions,
  type NameMention,
  type PoliticianName,
} from "@/lib/name-matching";
import { loadMentionBlocklist, type MentionBlocklist } from "@/lib/identity/mention-blocklist";
import { PENDING_VERDICT } from "@/lib/factchecks/pending-verdict";
import { generateDateSlug, generateUniqueSlug } from "@/lib/utils";
import { keepOneHomonym, RESERVED_FACTCHECK_SLUGS } from "@/services/sync/factchecks";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FactcheckFeedStats {
  source: string;
  desk: string;
  /** Items the feed returned. */
  itemsRead: number;
  /** Items left out because they belong to another section of the newsroom. */
  outOfDesk: number;
  /** Items already stored under the same URL. */
  knownUrl: number;
  /** Items already stored under another URL with the same title. */
  knownTitle: number;
  /** Items naming no published politician: outside the scope of the site. */
  noPolitician: number;
  /** Drafts created, waiting for the newsroom's verdict to be copied in the admin. */
  draftsCreated: number;
  mentionsCreated: number;
  /** Date of the most recent item kept from the feed, whether new or already stored. */
  latestItemAt: Date | null;
  /** Set when the feed could not be read: the other feeds are still processed. */
  error?: string;
}

export interface FactcheckFeedSyncResult {
  feeds: FactcheckFeedStats[];
  draftsCreated: number;
  errors: string[];
}

export interface FeedCandidate {
  url: string;
  title: string;
  publishedAt: Date;
  mentions: NameMention[];
}

// ---------------------------------------------------------------------------
// Pure steps
// ---------------------------------------------------------------------------

/**
 * The article URL as it is stored: no fragment and no query string. Feeds append tracking to
 * their links ("#xtor=RSS-3", "?at_medium=display"), and `sourceUrl` is the key that tells an
 * article already imported from a new one. None of the registered desks puts the article
 * identity in the query. Returns null for anything that is not an http(s) URL.
 */
export function normalizeFeedUrl(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  url.hash = "";
  url.search = "";
  return url.toString();
}

/**
 * Whether the article belongs to the desk: on one of the newsroom's sites, and under the desk's
 * path when the feed relays other sections.
 */
export function isDeskArticle(feed: FactCheckFeed, url: string): boolean {
  const { hostname, pathname } = new URL(url);
  const onNewsroomSite = feed.hosts.some(
    (host) => hostname === host || hostname.endsWith(`.${host}`)
  );
  if (!onNewsroomSite) return false;
  return feed.pathPrefix === undefined || pathname.startsWith(feed.pathPrefix);
}

/**
 * Sorts the items of one feed into what is left out and what is a candidate draft. The mentions
 * are searched in the title and the feed's summary; a name shared by several published
 * politicians is dropped, as in the API sync, since nothing here tells them apart.
 */
export function selectFeedCandidates(
  feed: FactCheckFeed,
  items: RSSItem[],
  politicians: PoliticianName[],
  blocklist: Pick<MentionBlocklist, "isBlocked">
): {
  candidates: FeedCandidate[];
  outOfDesk: number;
  noPolitician: number;
  latestItemAt: Date | null;
} {
  const candidates: FeedCandidate[] = [];
  const seen = new Set<string>();
  let outOfDesk = 0;
  let noPolitician = 0;
  let latestItemAt: Date | null = null;

  for (const item of items) {
    const url = normalizeFeedUrl(item.link);
    if (url === null || !isDeskArticle(feed, url)) {
      outOfDesk++;
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);

    if (latestItemAt === null || item.pubDate > latestItemAt) latestItemAt = item.pubDate;

    // Full name only, as for press articles: a last name alone in a headline creates a draft for a
    // homonym ("Châtelet" for Bruno Chatelet, "le roi du Maroc" for Christian Le Roi), and 13 of
    // the first 29 feed drafts named one.
    const unblocked = findMentions(`${item.title} ${item.description ?? ""}`, politicians, {
      fullNameOnly: true,
    }).filter((m) => !blocklist.isBlocked(m.matchedName, m.politicianId));
    // No searched politician here: a name several politicians share is dropped whole.
    const { kept } = keepOneHomonym(unblocked, "");
    if (kept.length === 0) {
      noPolitician++;
      continue;
    }
    candidates.push({ url, title: item.title.trim(), publishedAt: item.pubDate, mentions: kept });
  }

  return { candidates, outOfDesk, noPolitician, latestItemAt };
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

async function generateUniqueFactCheckSlug(date: Date, title: string): Promise<string> {
  return generateUniqueSlug(
    generateDateSlug(date, title),
    async (s) =>
      RESERVED_FACTCHECK_SLUGS.has(s) ||
      Boolean(await db.factCheck.findUnique({ where: { slug: s }, select: { id: true } }))
  );
}

async function syncOneFeed(
  feed: FactCheckFeed,
  items: RSSItem[],
  politicians: PoliticianName[],
  blocklist: MentionBlocklist,
  dryRun: boolean
): Promise<FactcheckFeedStats> {
  const selection = selectFeedCandidates(feed, items, politicians, blocklist);
  const stats: FactcheckFeedStats = {
    source: feed.source,
    desk: feed.desk,
    itemsRead: items.length,
    outOfDesk: selection.outOfDesk,
    knownUrl: 0,
    knownTitle: 0,
    noPolitician: selection.noPolitician,
    draftsCreated: 0,
    mentionsCreated: 0,
    latestItemAt: selection.latestItemAt,
  };

  for (const candidate of selection.candidates) {
    const byUrl = await db.factCheck.findUnique({
      where: { sourceUrl: candidate.url },
      select: { id: true },
    });
    if (byUrl) {
      stats.knownUrl++;
      continue;
    }
    // The API may have stored the same article under a variant of its URL.
    const byTitle = await db.factCheck.findFirst({
      where: { title: { equals: candidate.title, mode: "insensitive" } },
      select: { id: true },
    });
    if (byTitle) {
      stats.knownTitle++;
      continue;
    }

    if (!dryRun) {
      try {
        await db.factCheck.create({
          data: {
            slug: await generateUniqueFactCheckSlug(candidate.publishedAt, candidate.title),
            title: candidate.title,
            // Filled in by an admin from the article, never guessed from the feed.
            claimText: "",
            claimant: null,
            verdict: PENDING_VERDICT,
            verdictRating: "UNVERIFIABLE",
            source: feed.source,
            sourceUrl: candidate.url,
            publishedAt: candidate.publishedAt,
            languageCode: "fr",
            publicationStatus: "DRAFT",
            mentions: {
              create: candidate.mentions.map((m) => ({
                politicianId: m.politicianId,
                matchedName: m.matchedName,
                fullNameMatch: m.fullNameMatch,
                isClaimant: false,
              })),
            },
          },
          select: { id: true },
        });
      } catch (error) {
        // A concurrent run stored the same URL between the lookup and the insert.
        if (error instanceof Error && error.message.includes("Unique constraint")) {
          stats.knownUrl++;
          continue;
        }
        throw error;
      }
    }
    stats.draftsCreated++;
    stats.mentionsCreated += candidate.mentions.length;
  }

  return stats;
}

export async function syncFactcheckFeeds(
  options: { dryRun?: boolean; feeds?: readonly FactCheckFeed[] } = {}
): Promise<FactcheckFeedSyncResult> {
  const { dryRun = false, feeds = FACTCHECK_FEEDS } = options;

  const politicians = await buildPoliticianIndex();
  const blocklist = await loadMentionBlocklist(DataSource.FACTCHECK);
  const client = new RSSClient();

  const result: FactcheckFeedSyncResult = { feeds: [], draftsCreated: 0, errors: [] };

  for (const feed of feeds) {
    try {
      const { items } = await client.fetchFeed({
        id: feed.source,
        name: `${feed.source} (${feed.desk})`,
        url: feed.url,
        priority: 1,
      });
      const stats = await syncOneFeed(feed, items, politicians, blocklist, dryRun);
      result.feeds.push(stats);
      result.draftsCreated += stats.draftsCreated;
    } catch (error) {
      // One newsroom's feed being down must not hide the others.
      const message = `${feed.source} (${feed.desk}) : ${error instanceof Error ? error.message : String(error)}`;
      result.errors.push(message);
      result.feeds.push({
        source: feed.source,
        desk: feed.desk,
        itemsRead: 0,
        outOfDesk: 0,
        knownUrl: 0,
        knownTitle: 0,
        noPolitician: 0,
        draftsCreated: 0,
        mentionsCreated: 0,
        latestItemAt: null,
        error: message,
      });
    }
  }

  return result;
}
