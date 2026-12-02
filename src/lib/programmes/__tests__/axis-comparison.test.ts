import { describe, expect, it } from "vitest";
import { buildAxisComparisons, describePosition } from "../axis-comparison";
import type { ComparablePlatform } from "../axis-comparison";

function platform(
  slug: string,
  shortName: string,
  proposals: Partial<ComparablePlatform["proposals"][number]>[]
): ComparablePlatform {
  return {
    party: { slug, name: `Parti ${shortName}`, shortName, color: "#123456" },
    election: { title: "Élections européennes 2024" },
    proposals: proposals.map((proposal) => ({
      axis: "ECONOMIC_ROLE",
      position: 0,
      summary: "Résumé",
      sourceUrl: "https://example.org/programme.pdf",
      sourceExcerpt: null,
      ...proposal,
    })),
  };
}

describe("describePosition", () => {
  it("nomme le pôle et l'intensité avec les mêmes mots des deux côtés", () => {
    expect(describePosition(0, "A", "B")).toBe("Position médiane entre les deux pôles");
    expect(describePosition(-3, "A", "B")).toBe("Nettement vers « A »");
    expect(describePosition(3, "A", "B")).toBe("Nettement vers « B »");
    expect(describePosition(-2, "A", "B")).toBe("Vers « A »");
    expect(describePosition(1, "A", "B")).toBe("Légèrement vers « B »");
  });
});

describe("buildAxisComparisons", () => {
  it("ne compare que les positions sourcées", () => {
    const comparisons = buildAxisComparisons([
      platform("b", "BBB", [{ position: 2 }]),
      platform("a", "AAA", [{ position: -1 }]),
      platform("c", "CCC", [{ position: 3, sourceUrl: null }]),
    ]);

    expect(comparisons).toHaveLength(1);
    const economy = comparisons[0]!;
    expect(economy.axis).toBe("ECONOMIC_ROLE");
    expect(economy.rows.map((row) => row.label)).toEqual(["AAA", "BBB", "CCC"]);
    expect(economy.rows[2]?.position).toBeNull();
    expect(economy.rows[1]?.position?.description).toBe(
      "Vers « Initiative privée et allègement réglementaire »"
    );
  });

  it("écarte un axe qu'un seul parti documente avec une source", () => {
    const comparisons = buildAxisComparisons([
      platform("a", "AAA", [{ axis: "IMMIGRATION" }]),
      platform("b", "BBB", [{ axis: "IMMIGRATION", sourceUrl: "  " }]),
    ]);
    expect(comparisons).toEqual([]);
  });

  it("laisse de côté les axes municipaux", () => {
    const comparisons = buildAxisComparisons([
      platform("a", "AAA", [{ axis: "MOBILITY" }]),
      platform("b", "BBB", [{ axis: "MOBILITY" }]),
    ]);
    expect(comparisons).toEqual([]);
  });
});
