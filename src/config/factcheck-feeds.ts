/**
 * Second way in for fact-checks: the public RSS feed of a newsroom's verification desk.
 *
 * The Google Fact Check Tools API only returns articles carrying ClaimReview markup. A newsroom
 * that stops emitting it, or emits it on part of its articles only, leaves the sync without a
 * sound. The feeds below belong to newsrooms of FACTCHECK_ALLOWED_SOURCES whose verification
 * articles were checked to reach the site through no other way.
 *
 * The registry is closed: a feed is added here by a person, after checking that it is the
 * newsroom's own verification desk. A feed only gives a title, a link and a date, so everything
 * it brings is a draft until an admin has copied the newsroom's verdict from the article
 * (src/lib/factchecks/pending-verdict.ts).
 */
export interface FactCheckFeed {
  /** Canonical label of the newsroom, as listed in FACTCHECK_ALLOWED_SOURCES. */
  source: string;
  /** Name of the verification desk, for the logs and the admin. */
  desk: string;
  url: string;
  /**
   * Sites the newsroom publishes on. An item linking anywhere else is not one of its articles
   * and is left out: the stored link is shown to readers as the newsroom's own.
   */
  hosts: readonly string[];
  /**
   * Path every kept article starts with, when the feed also relays other sections of the
   * newsroom. Unset: the feed is the desk's own and every item is kept.
   */
  pathPrefix?: string;
}

export const FACTCHECK_FEEDS: readonly FactCheckFeed[] = [
  {
    source: "Le Monde",
    desk: "Les Décodeurs",
    url: "https://www.lemonde.fr/les-decodeurs/rss_full.xml",
    hosts: ["lemonde.fr"],
    pathPrefix: "/les-decodeurs/",
  },
  {
    source: "Libération",
    desk: "CheckNews",
    url: "https://www.liberation.fr/arc/outboundfeeds/rss/category/checknews/?outputType=xml",
    hosts: ["liberation.fr"],
    pathPrefix: "/checknews/",
  },
  {
    source: "Franceinfo",
    desk: "Vrai ou faux",
    url: "https://www.francetvinfo.fr/vrai-ou-fake.rss",
    hosts: ["franceinfo.fr", "francetvinfo.fr"],
  },
  {
    source: "20 Minutes",
    desk: "Fake off",
    url: "https://www.20minutes.fr/feeds/rss-fake-off.xml",
    hosts: ["20minutes.fr"],
  },
];

/**
 * Days without any verification received from an allowed newsroom before it is reported as
 * silent, in the sync log, in the admin and on /statistiques/factchecks.
 */
export const FACTCHECK_SOURCE_SILENCE_DAYS = 30;
