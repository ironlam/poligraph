import { describe, expect, it } from "vitest";
import {
  BAND_FULL_MAX,
  BAND_WINDOW_SIDE,
  buildSeanceBand,
  scrutinSubject,
  type BandScrutin,
} from "../seance-band";

describe("scrutinSubject", () => {
  it.each([
    [
      "l'amendement n° 72 de Mme Florence Goulet à l'article premier de la proposition de loi visant à protéger nos forêts en encadrant les coupes rases (première lecture).",
      "amendement n° 72",
    ],
    [
      "l'amendement n° 2 (rect.) de M. Brosse et les amendements identiques suivants à l'article premier",
      "amendement n° 2 rectifié",
    ],
    [
      "le sous-amendement n° 197 de Mme Florence Goulet à l'amendement n° 11 (rect.) de M. Dragon à l'article premier",
      "sous-amendement n° 197",
    ],
    [
      "sur les amendements identiques n° II-1842 rectifié, présenté par Mme Céline Brulin",
      "amendements identiques n° II-1842 rectifié",
    ],
    [
      "l'ensemble de la proposition de loi visant à garantir (première lecture).",
      "ensemble du texte",
    ],
    ["l'article 3 du projet de loi de finances pour 2027 (première lecture).", "article 3"],
    ["l'article premier bis de la proposition de loi (première lecture).", "article premier bis"],
    ["l'article 42 sexies du projet de loi de finances (première lecture).", "article 42 sexies"],
    ["l'article 7 decies de la proposition de loi (première lecture).", "article 7 decies"],
    [
      "la motion de censure déposée en application de l'article 49, alinéa 2, de la Constitution",
      "motion de censure",
    ],
  ])("%s", (title, subject) => {
    expect(scrutinSubject(title)).toBe(subject);
  });

  it("cuts an unknown title to a short label", () => {
    const s = scrutinSubject(
      "la proposition de résolution visant à faire reconnaître l'origine professionnelle du cancer du sein (article 34-1 de la Constitution)."
    );
    expect(s.length).toBeLessThanOrEqual(60);
    expect(s.startsWith("proposition de résolution")).toBe(true);
  });
});

const row = (sequence: number, result: "ADOPTED" | "REJECTED" = "REJECTED"): BandScrutin => ({
  id: `s${sequence}`,
  slug: `slug-${sequence}`,
  sequence,
  result,
  title: `l'amendement n° ${sequence - 10000} de M. X à l'article premier`,
});
const href = (r: BandScrutin) => `/parlement/votes/${r.slug}`;

describe("buildSeanceBand", () => {
  it("orders by sequence, whatever the input order, and links previous and next", () => {
    const rows = [row(10348), row(10316), row(10347), row(10326, "ADOPTED")];
    const band = buildSeanceBand(rows, "s10347", href)!;
    expect(band.items.map((i) => i.sequence)).toEqual([10316, 10326, 10347, 10348]);
    expect(band.rank).toBe(3);
    expect(band.previous?.sequence).toBe(10326);
    expect(band.next?.sequence).toBe(10348);
    expect(band.first.sequence).toBe(10316);
    expect(band.adopted).toBe(1);
    expect(band.rejected).toBe(3);
    expect(band.windowed).toBe(false);
  });

  it("writes a complete label on every box and marks this vote", () => {
    const band = buildSeanceBand([row(10347), row(10348)], "s10348", href)!;
    expect(band.items[1]).toMatchObject({
      isCurrent: true,
      href: "/parlement/votes/slug-10348",
      ariaLabel: "Scrutin n° 10348, amendement n° 348, rejeté, ce vote",
    });
    expect(band.items[0]!.ariaLabel).toBe("Scrutin n° 10347, amendement n° 347, rejeté");
    expect(band.next).toBeNull();
  });

  it("shows every scrutin up to the threshold", () => {
    const rows = Array.from({ length: BAND_FULL_MAX }, (_, i) => row(10000 + i));
    const band = buildSeanceBand(rows, "s10000", href)!;
    expect(band.items).toHaveLength(BAND_FULL_MAX);
    expect(band.windowed).toBe(false);
  });

  it("shows a window around this vote beyond the threshold, previous and next on the whole sitting", () => {
    const rows = Array.from({ length: 101 }, (_, i) => row(20000 + i));
    const middle = buildSeanceBand(rows, "s20050", href)!;
    expect(middle.windowed).toBe(true);
    expect(middle.total).toBe(101);
    expect(middle.items).toHaveLength(2 * BAND_WINDOW_SIDE + 1);
    expect(middle.items[0]!.sequence).toBe(20040);
    expect(middle.items.at(-1)!.sequence).toBe(20060);

    const start = buildSeanceBand(rows, "s20000", href)!;
    expect(start.items[0]!.sequence).toBe(20000);
    expect(start.items).toHaveLength(BAND_WINDOW_SIDE + 1);
    expect(start.previous).toBeNull();
    expect(start.first.sequence).toBe(20000);
  });

  it("returns nothing for a sitting of one scrutin or a scrutin missing from it", () => {
    expect(buildSeanceBand([row(1)], "s1", href)).toBeNull();
    expect(buildSeanceBand([row(1), row(2)], "s9", href)).toBeNull();
  });
});
