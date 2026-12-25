import { describe, expect, it } from "vitest";
import {
  estPageDeContenu,
  formaterRapportCouverture,
  lecturesDesSources,
  liensInternes,
  lireSitemap,
  normaliserUrlSource,
  pagesARelire,
  sitemapsDeRobots,
} from "@/lib/measures/coverage-audit";

describe("normaliserUrlSource", () => {
  it("makes two spellings of one page meet", () => {
    const a = normaliserUrlSource("http://www.exemple.fr/programme/sante/?utm_source=x#haut");
    const b = normaliserUrlSource("https://exemple.fr/programme/sante");
    expect(a).toBe(b);
  });

  it("keeps the parameters that change the page", () => {
    expect(normaliserUrlSource("https://exemple.fr/article?id=2")).not.toBe(
      normaliserUrlSource("https://exemple.fr/article?id=3")
    );
  });

  it("refuses what is not an http address", () => {
    expect(normaliserUrlSource("mailto:contact@exemple.fr")).toBeNull();
    expect(normaliserUrlSource("pas une adresse")).toBeNull();
  });
});

describe("lireSitemap", () => {
  it("separates pages from nested sitemaps and reads lastmod", () => {
    const xml = `<?xml version="1.0"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>https://exemple.fr/a?x=1&amp;y=2</loc><lastmod>2026-12-17T19:34:48Z</lastmod></url>
        <url><loc> https://exemple.fr/b </loc></url>
      </urlset>
      <sitemapindex><sitemap><loc>https://exemple.fr/posts-sitemap.xml</loc></sitemap></sitemapindex>`;
    expect(lireSitemap(xml)).toEqual({
      pages: [
        { url: "https://exemple.fr/a?x=1&y=2", lastmod: "2026-12-17T19:34:48Z" },
        { url: "https://exemple.fr/b", lastmod: null },
      ],
      sitemaps: ["https://exemple.fr/posts-sitemap.xml"],
    });
  });

  it("reads robots.txt declarations", () => {
    expect(
      sitemapsDeRobots(
        "User-agent: *\nSitemap: https://exemple.fr/s1.xml\nsitemap:https://exemple.fr/s2.xml"
      )
    ).toEqual(["https://exemple.fr/s1.xml", "https://exemple.fr/s2.xml"]);
  });
});

describe("liensInternes", () => {
  it("keeps same-host pages and PDFs, drops assets and other hosts", () => {
    const html = `
      <a href="/le-programme.html">Programme</a>
      <a href="assets/documents/rapport.pdf">Rapport</a>
      <a href="https://www.exemple.fr/le-programme.html#mesure-2">Ancre</a>
      <a href="https://youtube.com/watch?v=1">Vidéo</a>
      <a href="/logo.png">Logo</a>
      <a href="mailto:a@b.fr">Mail</a>`;
    expect(liensInternes(html, "https://exemple.fr/").sort()).toEqual([
      "https://exemple.fr/assets/documents/rapport.pdf",
      "https://exemple.fr/le-programme.html",
      "https://www.exemple.fr/le-programme.html",
    ]);
  });
});

describe("estPageDeContenu", () => {
  it("drops legal and utility pages for every site alike", () => {
    expect(estPageDeContenu("https://exemple.fr/mentions-legales/")).toBe(false);
    expect(estPageDeContenu("https://exemple.fr/tag/sante/")).toBe(false);
    expect(estPageDeContenu("https://exemple.fr/event/galette-2027-01-15/")).toBe(false);
    expect(estPageDeContenu("https://exemple.fr/notre-programme/sante/")).toBe(true);
  });

  it("narrows a party site to the listed sections", () => {
    const inclure = ["/document/"];
    expect(estPageDeContenu("https://parti.fr/document/programme.pdf", inclure)).toBe(true);
    expect(estPageDeContenu("https://parti.fr/actualites/fete", inclure)).toBe(false);
  });

  it("narrows a news site to the addresses naming the candidate", () => {
    const contient = ["kazib"];
    expect(estPageDeContenu("https://site.fr/Billet-d-Anasse-Kazib", undefined, contient)).toBe(
      true
    );
    expect(
      estPageDeContenu("https://site.fr/14-films-pour-les-vacances", undefined, contient)
    ).toBe(false);
  });
});

describe("pagesARelire", () => {
  const lecture = new Date("2026-11-27T12:00:00Z");
  const sources = [{ url: "https://www.exemple.fr/notre-programme/sante/", createdAt: lecture }];

  it("lists a used page only when it changed after our reading", () => {
    const pages = [
      { url: "https://exemple.fr/notre-programme/sante", lastmod: "2026-12-17" },
      { url: "https://exemple.fr/notre-programme/sante?utm_source=x", lastmod: "2026-12-17" },
    ];
    expect(pagesARelire(pages, sources, lecture)).toEqual([
      { ...pages[0], etat: "MODIFIEE_DEPUIS", derniereLecture: lecture },
    ]);
    expect(pagesARelire([{ url: pages[0]!.url, lastmod: "2026-11-01" }], sources, lecture)).toEqual(
      []
    );
  });

  it("lists a never used page from the given date, undated ones only when an entry page links them", () => {
    const pages = [
      { url: "https://exemple.fr/ancien", lastmod: "2026-06-01" },
      { url: "https://exemple.fr/recent", lastmod: "2026-12-18" },
      { url: "https://exemple.fr/sans-date", lastmod: null },
      { url: "https://exemple.fr/liee-sans-date", lastmod: null, lien: true },
    ];
    expect(pagesARelire(pages, [], lecture).map((p) => p.url)).toEqual([
      "https://exemple.fr/recent",
      "https://exemple.fr/liee-sans-date",
    ]);
    expect(pagesARelire(pages, [], null)).toHaveLength(4);
  });
});

describe("formaterRapportCouverture", () => {
  it("puts the largest gap first and counts what it does not print", () => {
    const page = (n: number) => ({
      url: `https://exemple.fr/p${n}`,
      lastmod: null,
      etat: "JAMAIS_UTILISEE" as const,
      derniereLecture: null,
    });
    const rapport = formaterRapportCouverture(
      [
        {
          slug: "a",
          nom: "Candidate A",
          mesuresPubliees: 10,
          mesuresEnAttente: 0,
          derniereLecture: new Date("2026-11-27"),
          sites: [{ origine: "https://a.fr", pagesLues: 1, erreur: null }],
          pages: [page(1)],
        },
        {
          slug: "b",
          nom: "Candidat B",
          mesuresPubliees: 0,
          mesuresEnAttente: 0,
          derniereLecture: null,
          sites: [{ origine: "https://b.fr", pagesLues: 3, erreur: null }],
          pages: [page(1), page(2), page(3)],
        },
        {
          slug: "c",
          nom: "Candidat C",
          mesuresPubliees: 0,
          mesuresEnAttente: 0,
          derniereLecture: null,
          sites: null,
          pages: [],
        },
      ],
      new Date("2026-12-25"),
      2
    );
    expect(rapport.indexOf("| Candidat B")).toBeLessThan(rapport.indexOf("| Candidate A"));
    expect(rapport).toContain("aucun site enregistré");
    expect(rapport).toContain("et 1 autres pages");
    expect(rapport).not.toContain("## Candidat C");
  });
});

describe("lecturesDesSources", () => {
  it("counts a source copied into a later revision as no new reading", () => {
    const lue = new Date("2026-10-31");
    const copie = new Date("2026-12-20");
    const ajout = new Date("2026-12-22");
    const lectures = lecturesDesSources([
      [
        // Given out of order on purpose: creation order decides.
        {
          createdAt: copie,
          sources: [
            { url: "https://exemple.fr/sante/", createdAt: copie },
            { url: "https://exemple.fr/discours", createdAt: ajout },
          ],
        },
        { createdAt: lue, sources: [{ url: "https://exemple.fr/sante", createdAt: lue }] },
      ],
    ]);
    expect(lectures).toEqual([
      { url: "https://exemple.fr/sante", createdAt: lue },
      { url: "https://exemple.fr/discours", createdAt: ajout },
    ]);
  });
});
