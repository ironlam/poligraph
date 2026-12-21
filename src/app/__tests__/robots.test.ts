// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AssembleePage from "@/app/institutions/assemblee-nationale/page";
import { ROUTES } from "@/config/routes";
import type { MetadataRoute } from "next";
import { OG_IMAGE_DISALLOW_PATHS, SOCIAL_PREVIEW_USER_AGENTS } from "@/lib/seo/og-image-robots";
import { VOTES_LISTING_FILTER_KEYS } from "@/lib/seo/listing-filters";
import { SITEMAP_SHARD_IDS } from "@/lib/seo/sitemap-tags";
import { SITE_URL } from "@/config/site";
import { BLOCKED_USER_AGENTS } from "@/lib/seo/blocked-crawlers";

const ORIGINAL_VERCEL_ENV = process.env.VERCEL_ENV;

/** Import fresh each time: robots.ts reads VERCEL_ENV at module scope. */
async function loadRobots(vercelEnv: string | undefined): Promise<MetadataRoute.Robots> {
  if (vercelEnv === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = vercelEnv;
  vi.resetModules();
  const mod = await import("../robots");
  return mod.default();
}

const asArray = (v: string | string[] | undefined): string[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v];

/**
 * Google's robots.txt path matching: a rule is a prefix match, `*` stands for any run of
 * characters, and a trailing `$` anchors the end. Implemented rather than approximated
 * with startsWith/includes, because a rule like `/parlement/votes?*theme=` must NOT match
 * `/parlement/votes/themes/sante`, the exact boundary this file is here to protect.
 */
function matchesRobotsPattern(pattern: string, url: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const source =
    "^" +
    body
      .split("*")
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*") +
    (anchored ? "$" : "");
  return new RegExp(source).test(url);
}

const groupFor = (rules: MetadataRoute.Robots, agent: string) => {
  const list = Array.isArray(rules.rules) ? rules.rules : [rules.rules!];
  return list.find((r) => asArray(r.userAgent).includes(agent));
};

afterEach(() => {
  if (ORIGINAL_VERCEL_ENV === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = ORIGINAL_VERCEL_ENV;
  vi.resetModules();
});

describe("robots.txt (non-production)", () => {
  it("blocks everything and announces no sitemap", async () => {
    const robots = await loadRobots("preview");
    const generic = groupFor(robots, "*")!;
    expect(asArray(generic.disallow)).toEqual(["/"]);
    expect(robots.sitemap).toBeUndefined();
  });
});

describe("robots.txt (production)", () => {
  it("laisse les résolveurs de noms de lois et la désambiguïsation consultables", async () => {
    const rules = await loadRobots("production");
    const disallow = asArray(groupFor(rules, "*")!.disallow);
    for (const path of [
      "/parlement/lois/loi-exemple",
      "/parlement/lois/loi-exemple/dossiers",
      "/parlement/dossiers/loi-exemple",
    ]) {
      expect(disallow.some((pattern) => matchesRobotsPattern(pattern, path))).toBe(false);
    }
  });
  let robots: MetadataRoute.Robots;

  beforeEach(async () => {
    robots = await loadRobots("production");
  });

  it("la page pédagogique de l'Assemblée ne lie aucune facette de votes interdite", () => {
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(AssembleePage()), "text/html");
    const links = [...doc.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")!);
    expect(links).toContain(ROUTES.assembleeNationale);
    const patterns = asArray(groupFor(robots, "*")!.disallow).filter((p) =>
      p.startsWith("/parlement/votes?")
    );
    expect(patterns).toHaveLength(VOTES_LISTING_FILTER_KEYS.length);
    for (const href of links) {
      const url = new URL(href, SITE_URL);
      expect(patterns.some((p) => matchesRobotsPattern(p, url.pathname + url.search))).toBe(false);
    }
  });

  it("announces every sitemap shard", () => {
    // One entry per shard id, the list generateSitemaps() in src/app/sitemap.ts derives from too.
    const sitemaps = asArray(robots.sitemap as string[]);
    expect(sitemaps).toHaveLength(SITEMAP_SHARD_IDS.length);
    // 6: the indexable fact-checks.
    expect(sitemaps.at(-1)).toBe(`${SITE_URL}/sitemap/6.xml`);
  });

  describe("generic crawlers", () => {
    const disallow = () => asArray(groupFor(robots, "*")!.disallow);

    it("keeps the site allowed at the root", () => {
      expect(asArray(groupFor(robots, "*")!.allow)).toEqual(["/"]);
    });

    it.each(["/admin/", "/api/admin/"])("blocks the private surface %s", (path) => {
      expect(disallow()).toContain(path);
    });

    // One address per page of the site (`?from=`), each rendered on demand.
    it.each(["/signaler", "/signaler?from=%2Fpolitiques%2Fexemple"])(
      "blocks the feedback form %s, for social bots too",
      (url) => {
        const social = asArray(groupFor(robots, SOCIAL_PREVIEW_USER_AGENTS[0])!.disallow);
        for (const rules of [disallow(), social]) {
          expect(rules.some((pattern) => matchesRobotsPattern(pattern, url))).toBe(true);
        }
      }
    );

    it.each(OG_IMAGE_DISALLOW_PATHS)("blocks the opengraph-image route %s", (path) => {
      expect(disallow()).toContain(path);
    });

    // Each filter key must have its own rule: robots.txt has no boolean logic, so a
    // single pattern cannot cover a facet space that combines keys in any order.
    it.each(VOTES_LISTING_FILTER_KEYS)("blocks the /parlement/votes ?%s facet", (key) => {
      expect(disallow()).toContain(`/parlement/votes?*${key}=`);
    });

    // The two indexable variants of the listing carry none of those keys, and the
    // detail/theme routes live under a `/` rather than a `?`, so no rule reaches them.
    it.each([
      "/parlement/votes",
      "/parlement/votes?filter=expliques",
      "/parlement/votes/themes/sante",
      "/parlement/votes/2026-07-02-l-amendement-n-76",
    ])("leaves %s crawlable", (url) => {
      const blocking = disallow().filter((pattern) => matchesRobotsPattern(pattern, url));
      expect(blocking).toEqual([]);
    });

    // Subtopics x candidates: a multiplicative space of noindex pages rendered on demand.
    it("blocks the candidate filter of a presidential subtopic listing", () => {
      const url =
        "/elections/presidentielle-2027/recherche?sous-theme=retraites&candidat=camille-riviere";
      expect(disallow().some((pattern) => matchesRobotsPattern(pattern, url))).toBe(true);
    });

    // The rule stops at the search route: the same key filters other presidential pages.
    it.each([
      "/elections/presidentielle-2027/recherche?sous-theme=retraites",
      "/elections/presidentielle-2027/comparer?candidat=camille-riviere&candidat=alex-martin",
      "/elections/presidentielle-2027/affaires-judiciaires?candidat=camille-riviere",
      "/elections/presidentielle-2027/candidats/camille-riviere",
      "/elections/presidentielle-2027/themes/retraites",
    ])("leaves %s crawlable", (url) => {
      const blocking = disallow().filter((pattern) => matchesRobotsPattern(pattern, url));
      expect(blocking).toEqual([]);
    });

    // These facets carry the largest share of the site's organic clicks, so their
    // duplicate handling is canonical-only, never a crawl block.
    it.each(["mandat", "parti", "certainty", "view"])(
      "never blocks the /affaires/condamnations ?%s facet",
      (key) => {
        expect(disallow()).not.toContain(`/affaires/condamnations?*${key}=`);
        expect(disallow()).not.toContain(`/*?*${key}=`);
      }
    );
  });

  describe("crawlers slowed down by Crawl-delay", () => {
    it.each(["ShapBot", "ClaudeBot"])("gives %s a delay between two requests", (agent) => {
      expect(groupFor(robots, agent)!.crawlDelay).toBeGreaterThanOrEqual(5);
    });

    // A named group replaces the generic one for that crawler: forgetting a rule here would
    // reopen to these two what is closed to everyone else.
    it.each(["ShapBot", "ClaudeBot"])(
      "restates every rule of the generic group for %s",
      (agent) => {
        const generic = asArray(groupFor(robots, "*")!.disallow);
        expect(asArray(groupFor(robots, agent)!.disallow)).toEqual(generic);
        expect(generic.length).toBeGreaterThan(5);
      }
    );

    // ClaudeBot crawled at exactly the pace a ten-second delay allows, all day long.
    it("slows ClaudeBot down to one page a minute at most", () => {
      expect(groupFor(robots, "ClaudeBot")!.crawlDelay).toBeGreaterThanOrEqual(60);
    });

    it("leaves every other crawler without a delay", () => {
      expect(groupFor(robots, "*")!.crawlDelay).toBeUndefined();
      expect(groupFor(robots, SOCIAL_PREVIEW_USER_AGENTS[0])!.crawlDelay).toBeUndefined();
    });
  });

  describe("crawlers blocked from the whole site", () => {
    it.each(BLOCKED_USER_AGENTS)("blocks %s at the root", (agent) => {
      const group = groupFor(robots, agent)!;
      expect(asArray(group.disallow)).toEqual(["/"]);
      expect(asArray(group.allow)).toEqual([]);
    });

    // These bring search traffic or citations: a block here would cost readers.
    it.each(["Googlebot", "Bingbot", "PerplexityBot", "OAI-SearchBot", "GPTBot", "ClaudeBot"])(
      "never blocks %s",
      (agent) => {
        expect(BLOCKED_USER_AGENTS as readonly string[]).not.toContain(agent);
        const group = groupFor(robots, agent) ?? groupFor(robots, "*")!;
        expect(asArray(group.disallow)).not.toContain("/");
      }
    );

    it("keeps social preview bots out of the blocked group", () => {
      for (const agent of SOCIAL_PREVIEW_USER_AGENTS) {
        expect(BLOCKED_USER_AGENTS as readonly string[]).not.toContain(agent);
      }
    });
  });

  describe("social preview crawlers", () => {
    it("gives every social user agent its own group", () => {
      for (const agent of SOCIAL_PREVIEW_USER_AGENTS) {
        expect(groupFor(robots, agent)).toBeDefined();
      }
    });

    // The whole point of the group: these bots honour robots.txt, so blocking the OG
    // route for them would silently break link previews on every platform.
    it.each(OG_IMAGE_DISALLOW_PATHS)("does not block %s for social bots", (path) => {
      const social = groupFor(robots, SOCIAL_PREVIEW_USER_AGENTS[0])!;
      expect(asArray(social.disallow)).not.toContain(path);
    });

    // A crawler obeys only the most specific group naming it and ignores the `*` group,
    // so the shared rules have to be restated here or they stop applying.
    it.each(["/admin/", "/api/admin/", "/elections/municipales-2014/"])(
      "still blocks the shared path %s for social bots",
      (path) => {
        const social = groupFor(robots, SOCIAL_PREVIEW_USER_AGENTS[0])!;
        expect(asArray(social.disallow)).toContain(path);
      }
    );
  });
});
