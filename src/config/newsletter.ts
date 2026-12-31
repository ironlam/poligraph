/**
 * The Poligraph newsletter, published on Substack. The site shows its latest articles on the home
 * page (block « À lire ») and, on a page whose subject an article covers, one line that leads to it.
 * The articles stay on Substack: the site never copies their text, only the title, the standfirst
 * and the cover picture that the public feed gives.
 */

export const NEWSLETTER_ORIGIN = "https://poligraph.substack.com";
export const NEWSLETTER_FEED_URL = `${NEWSLETTER_ORIGIN}/feed`;
export const NEWSLETTER_ARCHIVE_URL = `${NEWSLETTER_ORIGIN}/archive`;

/** Only these addresses are linked or shown, whatever the feed says. */
export const NEWSLETTER_ARTICLE_PREFIX = `${NEWSLETTER_ORIGIN}/p/`;
export const NEWSLETTER_IMAGE_PREFIX = "https://substackcdn.com/image/fetch/";

/** Past this many days without a new article, the home block shrinks to one line without picture. */
export const NEWSLETTER_STALE_AFTER_DAYS = 30;

/** Where a link to Substack sits, kept in the Umami events and in the campaign of the link. */
export type NewsletterPlacement = "accueil" | "budget";

/**
 * Address of an article or of the archive, with the campaign of the placement. External links carry
 * `noreferrer` (AGENTS.md), so these parameters are what tells Substack which block brought the reader.
 */
export function newsletterHref(url: string, placement: NewsletterPlacement): string {
  const target = new URL(url);
  target.searchParams.set("utm_source", "poligraph.fr");
  target.searchParams.set("utm_medium", "referral");
  target.searchParams.set("utm_campaign", placement);
  return target.toString();
}

export interface NewsletterPageLink {
  /** Path of the page that shows the line. */
  path: string;
  /** Address of the article, under NEWSLETTER_ARTICLE_PREFIX. */
  url: string;
  /** Title as published, shown as written. */
  title: string;
  /** Last day (YYYY-MM-DD, Paris) the line is shown: past it, the subject is no longer news. */
  until: string;
}

/**
 * Articles shown on the page of their subject. One line per page at most: the first entry whose
 * date has not passed. Add an entry when an article answers a question the page raises.
 */
export const NEWSLETTER_PAGE_LINKS: readonly NewsletterPageLink[] = [
  {
    path: "/comprendre/budget-et-dette",
    url: `${NEWSLETTER_ARTICLE_PREFIX}budget-2027-ce-que-le-conseil-constitutionnel`,
    title: "Budget 2027 : ce que le Conseil constitutionnel peut encore décider",
    until: "2027-02-28",
  },
];

function parisDay(date: Date): string {
  return date.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
}

/** The article to show on a page, or null when none is set or its date has passed. */
export function newsletterLinkFor(path: string, now: Date): NewsletterPageLink | null {
  const today = parisDay(now);
  return NEWSLETTER_PAGE_LINKS.find((link) => link.path === path && today <= link.until) ?? null;
}
