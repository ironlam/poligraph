import { describe, it, expect } from "vitest";
import { groupDeclarationLinks, unpublishedLabel } from "@/lib/declarations/declaration-links";
import type { DeclarationInput } from "@/lib/declarations/declaration-links";

const d = (id: string, type: string, year: number): DeclarationInput => ({
  id,
  type,
  year,
  hatvpUrl: `https://hatvp/${id}`,
  pdfUrl: null,
});

describe("groupDeclarationLinks", () => {
  it("splits interets/patrimoine, sorts year desc, marks most-recent year", () => {
    const g = groupDeclarationLinks([
      d("a", "INTERETS", 2025),
      d("b", "INTERETS", 2026),
      d("c", "PATRIMOINE_MODIFICATION", 2026),
      d("e", "PATRIMOINE_DEBUT_MANDAT", 2025),
    ]);
    expect(g.interets.map((l) => l.year)).toEqual([2026, 2025]);
    expect(g.interets[0]!.isMostRecentYear).toBe(true);
    expect(g.interets[1]!.isMostRecentYear).toBe(false);
    expect(g.interets[0]!.label).toBe("Intérêts 2026");
    expect(g.patrimoine[0]!.label).toBe("Modification 2026");
  });

  it("deterministic type order at equal year (DEBUT < MODIF < FIN)", () => {
    const g = groupDeclarationLinks([
      d("x", "PATRIMOINE_FIN_MANDAT", 2025),
      d("y", "PATRIMOINE_DEBUT_MANDAT", 2025),
      d("z", "PATRIMOINE_MODIFICATION", 2025),
    ]);
    expect(g.patrimoine.map((l) => l.label)).toEqual([
      "Début mandat 2025",
      "Modification 2025",
      "Fin mandat 2025",
    ]);
  });

  it("marks all entries sharing the max year (no single-latest claim)", () => {
    const g = groupDeclarationLinks([d("a", "INTERETS", 2026), d("b", "INTERETS", 2026)]);
    expect(g.interets.every((l) => l.isMostRecentYear)).toBe(true);
  });

  it("uses pdfUrl when present, else hatvpUrl", () => {
    const g = groupDeclarationLinks([
      { id: "a", type: "INTERETS", year: 2026, hatvpUrl: "H", pdfUrl: "P" },
    ]);
    expect(g.interets[0]!.url).toBe("P");
  });

  it("never links an asset declaration: its PDF is not published online", () => {
    const g = groupDeclarationLinks([
      { id: "a", type: "PATRIMOINE_DEBUT_MANDAT", year: 2025, hatvpUrl: "H", pdfUrl: "P" },
      { id: "b", type: "PATRIMOINE_MODIFICATION", year: 2025, hatvpUrl: "H", pdfUrl: null },
    ]);
    expect(g.patrimoine.map((l) => l.url)).toEqual([null, null]);
  });

  it("keeps the President's asset declaration link: HATVP publishes it", () => {
    const pdf = "https://www.hatvp.fr/livraison/dossiers/macron-emmanuel-dsp20722-president.pdf";
    const g = groupDeclarationLinks([
      { id: "a", type: "PATRIMOINE_DEBUT_MANDAT", year: 2022, hatvpUrl: "H", pdfUrl: pdf },
    ]);
    expect(g.patrimoine[0]!.url).toBe(pdf);
  });
});

describe("déclaration que la HATVP ne publie plus", () => {
  const withdrawn = new Date("2026-12-07T14:30:00Z");

  it("stays listed, dated and without a link", () => {
    const g = groupDeclarationLinks([
      {
        ...d("a", "INTERETS", 2022),
        pdfUrl: "https://www.hatvp.fr/livraison/dossiers/a.pdf",
        unpublishedAt: withdrawn,
      },
      { ...d("b", "INTERETS", 2024), pdfUrl: "https://www.hatvp.fr/livraison/dossiers/b.pdf" },
    ]);
    expect(g.interets.map((l) => l.url)).toEqual([
      "https://www.hatvp.fr/livraison/dossiers/b.pdf",
      null,
    ]);
    expect(g.interets[1]!.unpublishedAt).toEqual(withdrawn);
    expect(g.interets[0]!.unpublishedAt).toBeNull();
  });

  it("drops the link of a withdrawn presidential asset declaration too", () => {
    const g = groupDeclarationLinks([
      {
        ...d("p", "PATRIMOINE_FIN_MANDAT", 2022),
        pdfUrl: "https://www.hatvp.fr/livraison/dossiers/x-president.pdf",
        unpublishedAt: "2026-12-07T14:30:00.000Z",
      },
    ]);
    expect(g.patrimoine[0]!.url).toBeNull();
    expect(g.patrimoine[0]!.unpublishedAt).toEqual(withdrawn);
  });

  it("words the withdrawal with the Paris day it was noticed", () => {
    expect(unpublishedLabel(new Date("2026-12-07T23:30:00Z"))).toBe(
      "n'est plus publiée par la HATVP (constaté le 8 décembre 2026)"
    );
  });
});
