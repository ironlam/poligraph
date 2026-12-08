import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/identity/mention-blocklist", () => ({ loadMentionBlocklist: vi.fn() }));

import { FACTCHECK_FEEDS, type FactCheckFeed } from "@/config/factcheck-feeds";
import { FACTCHECK_ALLOWED_SOURCES } from "@/config/labels";
import type { RSSItem } from "@/lib/api/rss";
import { normalizeText, type PoliticianName } from "@/lib/name-matching";
import {
  isDeskArticle,
  normalizeFeedUrl,
  selectFeedCandidates,
} from "@/services/sync/factcheck-feeds";

function politician(id: string, firstName: string, lastName: string): PoliticianName {
  const fullName = `${firstName} ${lastName}`;
  return {
    id,
    fullName,
    firstName,
    lastName,
    normalizedFullName: normalizeText(fullName),
    normalizedLastName: normalizeText(lastName),
  };
}

function item(title: string, link: string, pubDate = "2026-12-04T10:00:00Z"): RSSItem {
  return { title, link, guid: link, pubDate: new Date(pubDate) };
}

const politicians = [
  politician("p1", "Camille", "Durandal"),
  politician("p2", "Jeanne", "Morvanec"),
  politician("p3", "Paul", "Morvanec"),
];
const noBlock = { isBlocked: () => false };

const desk: FactCheckFeed = {
  source: "Le Monde",
  desk: "Les Décodeurs",
  url: "https://www.example.org/rss.xml",
  hosts: ["lemonde.fr"],
  pathPrefix: "/les-decodeurs/",
};

describe("registre des flux", () => {
  it("ne lit que des rédactions de la liste publiable", () => {
    for (const feed of FACTCHECK_FEEDS) {
      expect(FACTCHECK_ALLOWED_SOURCES).toContain(feed.source);
    }
  });

  it("ne lit que des flux en https, un seul par rédaction", () => {
    for (const feed of FACTCHECK_FEEDS) {
      expect(feed.url.startsWith("https://")).toBe(true);
      expect(feed.hosts.length).toBeGreaterThan(0);
    }
    const sources = FACTCHECK_FEEDS.map((feed) => feed.source);
    expect(new Set(sources).size).toBe(sources.length);
  });
});

describe("normalizeFeedUrl", () => {
  it("retire le suivi ajouté par le flux, qui ferait passer un article connu pour un nouveau", () => {
    expect(
      normalizeFeedUrl("https://www.franceinfo.fr/vrai-ou-fake/a_1.html#xtor=RSS-3-%5Bvrai%5D")
    ).toBe("https://www.franceinfo.fr/vrai-ou-fake/a_1.html");
    expect(
      normalizeFeedUrl("https://www.20minutes.fr/politique/1-titre?at_medium=display&at_campaign=1")
    ).toBe("https://www.20minutes.fr/politique/1-titre");
  });

  it("refuse ce qui n'est pas une adresse web", () => {
    expect(normalizeFeedUrl("")).toBeNull();
    expect(normalizeFeedUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeFeedUrl("/article/relatif")).toBeNull();
  });
});

describe("isDeskArticle", () => {
  it("écarte les articles d'une autre rubrique relayés par le flux", () => {
    expect(isDeskArticle(desk, "https://www.lemonde.fr/les-decodeurs/article/2026/a.html")).toBe(
      true
    );
    expect(isDeskArticle(desk, "https://www.lemonde.fr/idees/article/2026/b.html")).toBe(false);
  });

  it("garde tout quand le flux est celui de la cellule", () => {
    const own: FactCheckFeed = {
      source: "20 Minutes",
      desk: "Fake off",
      url: desk.url,
      hosts: ["20minutes.fr"],
    };
    expect(isDeskArticle(own, "https://www.20minutes.fr/politique/1-titre")).toBe(true);
  });

  it("écarte un lien qui ne mène pas au site de la rédaction", () => {
    expect(isDeskArticle(desk, "https://lemonde.fr.example.org/les-decodeurs/a.html")).toBe(false);
    expect(isDeskArticle(desk, "https://example.org/les-decodeurs/a.html")).toBe(false);
  });
});

describe("selectFeedCandidates", () => {
  it("ne retient que les articles de la rubrique qui nomment un élu publié", () => {
    const result = selectFeedCandidates(
      desk,
      [
        item(
          "Camille Durandal a-t-elle raison sur le déficit ?",
          "https://www.lemonde.fr/les-decodeurs/article/2026/12/04/a_1.html?xtor=RSS"
        ),
        item(
          "Ce qu'il faut retenir du week-end",
          "https://www.lemonde.fr/les-decodeurs/article/2026/12/06/b_2.html",
          "2026-12-06T19:00:00Z"
        ),
        item("Camille Durandal en tribune", "https://www.lemonde.fr/idees/article/2026/c_3.html"),
      ],
      politicians,
      noBlock
    );

    expect(result.candidates).toEqual([
      {
        url: "https://www.lemonde.fr/les-decodeurs/article/2026/12/04/a_1.html",
        title: "Camille Durandal a-t-elle raison sur le déficit ?",
        publishedAt: new Date("2026-12-04T10:00:00Z"),
        mentions: [{ politicianId: "p1", matchedName: "Camille Durandal", fullNameMatch: true }],
      },
    ]);
    expect(result.outOfDesk).toBe(1);
    expect(result.noPolitician).toBe(1);
    // The latest article of the desk dates the feed, even when it names nobody.
    expect(result.latestItemAt).toEqual(new Date("2026-12-06T19:00:00Z"));
  });

  it("n'attribue pas un article à des homonymes que rien ne départage", () => {
    const result = selectFeedCandidates(
      desk,
      [item("Morvanec dit-il vrai ?", "https://www.lemonde.fr/les-decodeurs/article/d_4.html")],
      politicians,
      noBlock
    );
    expect(result.candidates).toEqual([]);
    expect(result.noPolitician).toBe(1);
  });

  it("respecte les paires retirées par un admin", () => {
    const result = selectFeedCandidates(
      desk,
      [item("Camille Durandal et le budget", "https://www.lemonde.fr/les-decodeurs/e_5.html")],
      politicians,
      { isBlocked: (_name: string, id: string) => id === "p1" }
    );
    expect(result.candidates).toEqual([]);
  });

  // December 2026: 13 of the first 29 feed drafts named a homonym found on a last name alone.
  it("ne crée aucun brouillon sur un nom de famille seul, particule comprise", () => {
    const named = [
      politician("lm", "Bruno", "Le Maire"),
      politician("df", "Guillain", "De France"),
      politician("dfr", "Béatrice", "De François"),
      politician("ch", "Bruno", "Chatelet"),
      politician("lr", "Christian", "Le Roi"),
    ];
    const titles = [
      "Non, le maire de Nice n'a pas interdit les crèches",
      "156 plaintes par jour dans les transports d'Île-de-France",
      "Sous la présidence de François Hollande, le chômage a-t-il baissé ?",
      "Travaux du Châtelet : la mairie a-t-elle menti ?",
      "Teddy Riner et le roi du Maroc : liaisons dangereuses ?",
    ];
    const result = selectFeedCandidates(
      desk,
      titles.map((t, i) => item(t, `https://www.lemonde.fr/les-decodeurs/n_${i}.html`)),
      named,
      noBlock
    );
    expect(result.candidates).toEqual([]);
    expect(result.noPolitician).toBe(titles.length);
  });

  it("garde un nom complet à particule", () => {
    const result = selectFeedCandidates(
      desk,
      [
        item(
          "Bruno Le Maire a-t-il raison sur la dette ?",
          "https://www.lemonde.fr/les-decodeurs/g.html"
        ),
      ],
      [politician("lm", "Bruno", "Le Maire")],
      noBlock
    );
    expect(result.candidates[0]?.mentions).toEqual([
      { politicianId: "lm", matchedName: "Bruno Le Maire", fullNameMatch: true },
    ]);
  });

  it("ne compte qu'une fois un article répété dans le flux", () => {
    const link = "https://www.lemonde.fr/les-decodeurs/f_6.html";
    const result = selectFeedCandidates(
      desk,
      [item("Camille Durandal, épisode 1", link), item("Camille Durandal, épisode 1", `${link}#x`)],
      politicians,
      noBlock
    );
    expect(result.candidates).toHaveLength(1);
  });
});
