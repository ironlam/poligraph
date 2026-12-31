import { cacheLife, cacheTag } from "next/cache";
import { XMLParser } from "fast-xml-parser";
import { NEWSLETTER_ARTICLE_PREFIX, NEWSLETTER_IMAGE_PREFIX } from "@/config/newsletter";
import { lireFluxNewsletter } from "@/lib/api/substack";
import { decodeHtmlEntities, stripHtml } from "@/lib/parsing/html-utils";

/**
 * Reader of the public feed of the Poligraph newsletter (Substack). Only the title, the
 * standfirst, the date, the address and the cover picture of each article leave this module: the
 * text of an article is never read nor shown, it stays on Substack.
 *
 * The feed is read under the site-wide "synced" profile (revalidate 24 h, AGENTS.md « Caching
 * strategy »): a shorter profile would lower the revalidate of every route that reads it. A new
 * article reaches the page within a day, or at once when an operator purges the "newsletter" tag
 * from the admin cache screen. An unchanged feed gives the same articles, so the regenerated page
 * is identical and nothing is written. When Substack does not answer, the refresh throws, nothing
 * is cached, and the last good read keeps being served until the profile's expire (30 days).
 */

export interface NewsletterArticle {
  title: string;
  /** Standfirst as published, plain text. Empty when the article has none. */
  description: string;
  url: string;
  /** ISO instant of publication. */
  publishedAt: string;
  /** Cover picture on the Substack image CDN, or null. */
  imageUrl: string | null;
}

/** Articles kept: the latest one shown large, the next one on a line. */
export const NEWSLETTER_ARTICLES_KEPT = 2;
const TITLE_MAX = 200;
const DESCRIPTION_MAX = 400;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  trimValues: true,
  processEntities: false,
  // Only the items' few fields are read; the HTML body of each article is skipped.
  stopNodes: ["rss.channel.item.content:encoded"],
});

function text(value: unknown, max: number): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const plain = decodeHtmlEntities(stripHtml(String(value)))
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

function under(prefix: string, value: unknown): string | null {
  if (typeof value !== "string") return null;
  const url = value.trim();
  return url.startsWith(prefix) && !/[\s"'<>]/.test(url) ? url : null;
}

/**
 * Pure. The latest articles of the feed, newest first. An item without title, without a valid
 * date or whose address is not an article of the newsletter is left out. Throws when the body is
 * not an RSS channel.
 */
export function parseNewsletterFeed(xml: string): NewsletterArticle[] {
  const doc = parser.parse(xml) as { rss?: { channel?: { item?: unknown } | string } };
  const channel = doc.rss?.channel;
  // An error page served with a 200 must not pass for an empty feed: it would replace the last
  // good read in the cache. Only a real RSS channel, even without items, is an answer.
  if (channel === undefined || channel === null)
    throw new Error("Réponse qui n'est pas un flux RSS");
  const raw = typeof channel === "object" ? channel.item : undefined;
  const items = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const articles: NewsletterArticle[] = [];
  for (const item of items as Record<string, unknown>[]) {
    const title = text(item.title, TITLE_MAX);
    const url = under(NEWSLETTER_ARTICLE_PREFIX, item.link);
    const date = new Date(typeof item.pubDate === "string" ? item.pubDate : NaN);
    if (!title || !url || Number.isNaN(date.getTime())) continue;
    const enclosure = item.enclosure as Record<string, unknown> | undefined;
    articles.push({
      title,
      description: text(item.description, DESCRIPTION_MAX),
      url,
      publishedAt: date.toISOString(),
      imageUrl: under(NEWSLETTER_IMAGE_PREFIX, enclosure?.["@_url"]),
    });
  }
  return articles
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, NEWSLETTER_ARTICLES_KEPT);
}

/**
 * The latest articles, or an empty list during the build, or when the feed did not answer and no
 * earlier read is cached. A failure is caught here, outside the cached reader, so
 * it is never kept.
 */
export async function getNewsletterArticles(): Promise<NewsletterArticle[]> {
  // The production build reaches no third party (scripts/check-build-network.mts): the home page
  // is prerendered without the block, and its first ISR regeneration reads the feed.
  if (process.env.NEXT_PHASE === "phase-production-build") return [];
  try {
    return await loadNewsletterArticles();
  } catch (error) {
    console.warn("[newsletter] lecture du flux impossible", String(error));
    return [];
  }
}

/** One request to the fixed feed address. Throws on any failure. */
async function loadNewsletterArticles(): Promise<NewsletterArticle[]> {
  "use cache";
  cacheLife("synced");
  cacheTag("newsletter");

  return parseNewsletterFeed(await lireFluxNewsletter());
}
