import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { Footer } from "../Footer";

vi.mock("@/lib/feature-flags", () => ({ getEnabledFlags: async () => new Set<string>() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/elections" }));

async function pied() {
  return render(await Footer()).container;
}

describe("Footer", () => {
  it("garde une cible tactile de 44 px sur chaque lien, sur téléphone seulement", async () => {
    const liens = [...(await pied()).querySelectorAll("a")];
    expect(liens.length).toBeGreaterThan(40);
    const sansCible = liens.filter((a) => {
      const c = a.className.split(" ");
      return !c.includes("min-h-11") || !c.includes("min-w-11");
    });
    expect(sansCible.map((a) => a.getAttribute("href"))).toEqual([]);
    // À partir de `sm`, la hauteur d'avant revient.
    expect(liens.every((a) => a.className.split(" ").includes("sm:min-h-0"))).toBe(true);
  });

  it("met les liens d'une rubrique à la suite sur téléphone, en colonne au delà", async () => {
    const listes = [...(await pied()).querySelectorAll("nav ul, nav + div ul")];
    expect(listes.length).toBeGreaterThan(5);
    for (const ul of listes) {
      expect(ul.className).toContain("flex-wrap");
      expect(ul.className).toContain("sm:block");
    }
  });

  it("ne cache aucun lien de la configuration", async () => {
    const { FOOTER_SECTIONS, DATA_SOURCES, RSS_FEEDS } = await import("@/config/navigation");
    const hrefs = new Set(
      [...(await pied()).querySelectorAll("a")].map((a) => a.getAttribute("href"))
    );
    const attendus = [
      ...FOOTER_SECTIONS.flatMap((s) => s.links.filter((l) => !l.featureFlag)),
      ...DATA_SOURCES,
      ...RSS_FEEDS,
    ].map((l) => l.href);
    expect(attendus.filter((h) => !hrefs.has(h))).toEqual([]);
  });
});
