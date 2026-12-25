import type { ChangelogType } from "@/generated/prisma";
import { SITE_URL } from "@/config/site";
import { buildRss, type RssItem } from "@/lib/rss";

export type PublicChangelogEntry = {
  id: string;
  type: ChangelogType;
  /** Calendar day, `AAAA-MM-JJ`. */
  date: string;
  title: string;
  body: string;
  sourceUrl: string | null;
};

const DAY_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** `2026-10-24` -> `24 octobre 2026`. The day is a calendar date: read it in UTC, never locally. */
export function formatChangelogDay(isoDay: string): string {
  return DAY_FORMAT.format(new Date(`${isoDay}T00:00:00Z`));
}

export interface ChangelogFeed {
  title: string;
  /** Path of the feed itself. */
  feedPath: string;
  description: string;
}

export const CHANGELOG_FEEDS = {
  all: {
    title: "Journal des évolutions de Poligraph",
    feedPath: "/changelog/rss.xml",
    description: "Les changements apportés à Poligraph, avec leur source.",
  },
  api: {
    title: "Évolutions de l'API Poligraph",
    feedPath: "/changelog/api/rss.xml",
    description:
      "Routes et champs de l'API publique ajoutés, modifiés ou retirés, annoncés avec préavis.",
  },
} as const satisfies Record<string, ChangelogFeed>;

export function buildChangelogRss(
  entries: readonly PublicChangelogEntry[],
  typeLabels: Record<PublicChangelogEntry["type"], string>,
  siteUrl: string = SITE_URL,
  feed: ChangelogFeed = CHANGELOG_FEEDS.all
): string {
  const items: RssItem[] = entries.map((entry) => {
    const link = `${siteUrl}/changelog#${entry.id}`;
    return {
      title: entry.title,
      link,
      guid: link,
      description: entry.sourceUrl ? `${entry.body} Source : ${entry.sourceUrl}` : entry.body,
      pubDate: new Date(`${entry.date}T00:00:00Z`),
      category: typeLabels[entry.type],
    };
  });

  return buildRss(
    {
      title: feed.title,
      link: `${siteUrl}/changelog`,
      feedUrl: `${siteUrl}${feed.feedPath}`,
      description: feed.description,
    },
    items
  );
}
