import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  connection: vi.fn(async () => {}),
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
  db: { $queryRaw: vi.fn(async () => []) },
}));

vi.mock("next/server", () => ({ connection: h.connection }));
vi.mock("next/cache", () => ({ cacheTag: h.cacheTag, cacheLife: h.cacheLife }));
vi.mock("@/lib/db", () => ({ db: h.db }));
vi.mock("@/lib/data/changelog", () => ({ getPublishedChangelog: async () => [] }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: async () => false }));

import ChartePage, { metadata } from "@/app/charte/page";
import MentionsLegalesPage from "@/app/mentions-legales/page";
import sitemap from "@/app/sitemap";
import { SITE_URL } from "@/config/site";
import { FOOTER_SECTIONS } from "@/config/navigation";
import { LLMS_TXT_SECTIONS } from "@/lib/seo/llms-txt";

function render(Page: () => React.ReactElement) {
  const html = renderToStaticMarkup(<Page />);
  return new DOMParser().parseFromString(html, "text/html");
}

describe("charte éditoriale", () => {
  it("is a self-canonical page with a dated version", () => {
    expect(metadata.alternates?.canonical).toBe("/charte");
    const text = render(ChartePage).body.textContent ?? "";
    expect(text).toContain("Version du 31 décembre 2026");
    expect(text).toContain("Association Sankofa");
  });

  it("does not publish the internal validation checklist", () => {
    const text = render(ChartePage).body.textContent ?? "";
    expect(text).not.toContain("Points à valider");
  });

  it("opens external links safely", () => {
    const links = render(ChartePage).querySelectorAll<HTMLAnchorElement>('a[target="_blank"]');
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.getAttribute("rel")).toContain("noopener");
    }
  });

  it("is linked from the footer, the legal notice, llms.txt and the sitemap", async () => {
    const projectLinks = FOOTER_SECTIONS.find((section) => section.title === "Le projet")?.links;
    expect(projectLinks).toContainEqual({ href: "/charte", label: "Charte éditoriale" });

    expect(render(MentionsLegalesPage).querySelector('a[href="/charte"]')).not.toBeNull();

    const llmsPaths = LLMS_TXT_SECTIONS.flatMap((section) => section.links.map((l) => l.path));
    expect(llmsPaths).toContain("/charte");

    const urls = (await sitemap({ id: Promise.resolve("0") })).map(({ url }) => url);
    expect(urls).toContain(SITE_URL + "/charte");
  });
});
