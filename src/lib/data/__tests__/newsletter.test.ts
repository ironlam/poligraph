import { describe, it, expect, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));

import { getNewsletterArticles, parseNewsletterFeed } from "@/lib/data/newsletter";

const IMG =
  "https://substackcdn.com/image/fetch/$s_!tNvF!,f_auto,q_auto:good,fl_progressive:steep/https%3A%2F%2Fsubstack-post-media.s3.amazonaws.com%2Fpublic%2Fimages%2F8db4f094_1200x630.png";

function item(fields: Record<string, string>, enclosure?: string): string {
  const body = Object.entries(fields)
    .map(([k, v]) => `<${k}><![CDATA[${v}]]></${k}>`)
    .join("");
  const enc = enclosure ? `<enclosure url="${enclosure}" length="0" type="image/jpeg"/>` : "";
  return `<item>${body}${enc}<content:encoded><![CDATA[<p>Texte complet <b>jamais lu</b></p>]]></content:encoded></item>`;
}

function feed(...items: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?><rss xmlns:content="http://purl.org/rss/1.0/modules/content/" version="2.0"><channel><title>Poligraph</title>${items.join("")}</channel></rss>`;
}

const budget = {
  title: "Budget 2027 : ce que le Conseil constitutionnel peut encore décider",
  description: "Onze recours, des mesures contest&#233;es, quatre issues possibles.",
  link: "https://poligraph.substack.com/p/budget-2027-ce-que-le-conseil-constitutionnel",
  pubDate: "Tue, 29 Dec 2026 23:32:00 GMT",
};
const bilan = {
  title: "L’aventure Poligraph : ce que 2026 m’a appris",
  description:
    "De quelques dizaines de visites par jour en f&#233;vrier &#224; 119 000 en d&#233;cembre.",
  link: "https://poligraph.substack.com/p/laventure-poligraph-ce-que-2026-ma",
  pubDate: "Thu, 24 Dec 2026 20:09:48 GMT",
};

describe("parseNewsletterFeed", () => {
  it("lit titre, chapô décodé, date, adresse et image, du plus récent au plus ancien", () => {
    const articles = parseNewsletterFeed(feed(item(bilan), item(budget, IMG)));
    expect(articles).toHaveLength(2);
    expect(articles[0]).toEqual({
      title: budget.title,
      description: "Onze recours, des mesures contestées, quatre issues possibles.",
      url: budget.link,
      publishedAt: "2026-12-29T23:32:00.000Z",
      imageUrl: IMG,
    });
    expect(articles[1]!.imageUrl).toBeNull();
    expect(articles[1]!.description).toContain("février à 119 000 en décembre");
  });

  it("ne garde que les deux derniers articles", () => {
    const old = { ...bilan, link: `${bilan.link}-2`, pubDate: "Mon, 01 Dec 2026 10:00:00 GMT" };
    const articles = parseNewsletterFeed(feed(item(old), item(bilan), item(budget)));
    expect(articles.map((a) => a.url)).toEqual([budget.link, bilan.link]);
  });

  it("écarte un lien hors de la newsletter, une image hors du CDN et un article sans date", () => {
    const articles = parseNewsletterFeed(
      feed(
        item({ ...budget, link: "https://example.org/p/x" }),
        item({ ...bilan, pubDate: "pas une date" }),
        item({ ...budget, link: `${budget.link}-bis` }, "https://tracker.example/pixel.png")
      )
    );
    expect(articles).toHaveLength(1);
    expect(articles[0]!.imageUrl).toBeNull();
  });

  it("rend le texte brut d'un titre balisé, sans interpréter le HTML", () => {
    const articles = parseNewsletterFeed(
      feed(item({ ...budget, title: "<script>alert(1)</script>Un <b>titre</b> &lt; 3 %" }))
    );
    expect(articles[0]!.title).not.toContain("<script>");
    expect(articles[0]!.title).toContain("Un titre");
  });

  it("rend une liste vide pour un flux valide sans article", () => {
    expect(parseNewsletterFeed(feed())).toEqual([]);
  });

  it("refuse une page HTML servie à la place du flux, pour garder la dernière lecture en cache", () => {
    expect(() => parseNewsletterFeed("<html><body>Erreur</body></html>")).toThrow();
    expect(() => parseNewsletterFeed("")).toThrow();
  });
});

describe("getNewsletterArticles", () => {
  it("ne joint pas Substack pendant le build de production", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    try {
      expect(await getNewsletterArticles()).toEqual([]);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      fetchSpy.mockRestore();
    }
  });
});
