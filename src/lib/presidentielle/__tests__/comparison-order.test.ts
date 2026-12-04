import { describe, expect, it } from "vitest";
import { orderComparisonMeasures, type RankableMeasure } from "../comparison-order";

function measure(
  id: string,
  precision: string | null,
  tier: string,
  publishedAt: string
): RankableMeasure {
  return { id, precision, sources: [{ tier, publishedAt: new Date(publishedAt) }] };
}

describe("orderComparisonMeasures", () => {
  it("place les mesures chiffrées avant les autres, quelle que soit la source", () => {
    const ordered = orderComparisonMeasures([
      measure("a", null, "PRIMARY", "2026-10-01"),
      measure("b", "OBJECTIF_SANS_CHIFFRE", "PRIMARY", "2026-11-01"),
      measure("c", "CHIFFREE", "SECONDARY", "2026-01-01"),
    ]);
    expect(ordered.map((item) => item.id)).toEqual(["c", "b", "a"]);
  });

  it("à précision égale, préfère la source primaire puis la plus récente", () => {
    const ordered = orderComparisonMeasures([
      measure("presse-recente", null, "SECONDARY", "2026-11-20"),
      measure("programme-ancien", null, "PRIMARY", "2026-03-01"),
      measure("programme-recent", null, "PRIMARY", "2026-09-01"),
    ]);
    expect(ordered.map((item) => item.id)).toEqual([
      "programme-recent",
      "programme-ancien",
      "presse-recente",
    ]);
  });

  it("retient la source la plus récente d'une mesure qui en a plusieurs", () => {
    const twice: RankableMeasure = {
      id: "deux-sources",
      precision: null,
      sources: [
        { tier: "SECONDARY", publishedAt: new Date("2026-02-01") },
        { tier: "PRIMARY", publishedAt: new Date("2026-10-01") },
      ],
    };
    const ordered = orderComparisonMeasures([measure("une", null, "PRIMARY", "2026-06-01"), twice]);
    expect(ordered.map((item) => item.id)).toEqual(["deux-sources", "une"]);
  });

  it("départage par identifiant et ne modifie pas le tableau reçu", () => {
    const input = [
      measure("m2", "CHIFFREE", "PRIMARY", "2026-05-01"),
      measure("m1", "CHIFFREE", "PRIMARY", "2026-05-01"),
    ];
    const ordered = orderComparisonMeasures(input);
    expect(ordered.map((item) => item.id)).toEqual(["m1", "m2"]);
    expect(input.map((item) => item.id)).toEqual(["m2", "m1"]);
  });
});
