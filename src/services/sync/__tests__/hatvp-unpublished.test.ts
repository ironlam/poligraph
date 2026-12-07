import { describe, expect, it } from "vitest";
import {
  MAX_WITHDRAWN_RATE,
  declarationKey,
  diffPublication,
  publishedFileNames,
  withdrawnRate,
  type StoredDeclaration,
} from "@/services/sync/hatvp-unpublished";

function stored(overrides: Partial<StoredDeclaration> = {}): StoredDeclaration {
  return {
    id: "d1",
    politicianId: "p1",
    type: "INTERETS",
    year: 2022,
    hatvpUrl: "https://www.hatvp.fr/pages_nominatives/dupont-jeanne",
    pdfUrl: "https://www.hatvp.fr/livraison/dossiers/dupont-jeanne-di1-depute-75.pdf",
    unpublishedAt: null,
    ...overrides,
  };
}

const evidence = (overrides = {}) => ({
  planned: new Set<string>(),
  publishedFiles: new Set<string>(),
  judged: new Set(["p1"]),
  ...overrides,
});

describe("publishedFileNames", () => {
  it("collects the PDF and the open data file of each row", () => {
    const files = publishedFileNames([
      { nom_fichier: "a.pdf", open_data: "a.xml" },
      { nom_fichier: "", open_data: "b.xml" },
    ]);
    expect([...files].sort()).toEqual(["a.pdf", "a.xml", "b.xml"]);
  });
});

describe("diffPublication", () => {
  it("dates a declaration the list no longer carries", () => {
    expect(diffPublication([stored()], evidence())).toEqual({
      withdrawn: ["d1"],
      restored: [],
      heldAsPublished: 1,
    });
  });

  it("keeps a declaration planned by this run", () => {
    const planned = new Set([declarationKey("p1", "INTERETS", 2022)]);
    expect(diffPublication([stored()], evidence({ planned })).withdrawn).toEqual([]);
  });

  it("keeps a declaration whose document is still listed, even under another year", () => {
    const publishedFiles = new Set(["dupont-jeanne-di1-depute-75.pdf"]);
    expect(diffPublication([stored()], evidence({ publishedFiles })).withdrawn).toEqual([]);
  });

  it("recognises a legacy row that stores the open data file as its page", () => {
    const row = stored({
      hatvpUrl: "https://www.hatvp.fr/livraison/dossiers/dupont-jeanne-di1.xml",
      pdfUrl: null,
    });
    const publishedFiles = new Set(["dupont-jeanne-di1.xml"]);
    expect(diffPublication([row], evidence({ publishedFiles })).withdrawn).toEqual([]);
  });

  it("says nothing about a politician the run cannot speak for", () => {
    const result = diffPublication([stored()], evidence({ judged: new Set<string>() }));
    expect(result).toEqual({ withdrawn: [], restored: [], heldAsPublished: 0 });
  });

  it("does not date twice: the first day noticed stands", () => {
    const row = stored({ unpublishedAt: new Date("2026-12-07T15:00:00Z") });
    expect(diffPublication([row], evidence())).toEqual({
      withdrawn: [],
      restored: [],
      heldAsPublished: 0,
    });
  });

  it("lifts the date when the HATVP lists the declaration again", () => {
    const row = stored({ unpublishedAt: new Date("2026-12-07T15:00:00Z") });
    const planned = new Set([declarationKey("p1", "INTERETS", 2022)]);
    expect(diffPublication([row], evidence({ planned }))).toEqual({
      withdrawn: [],
      restored: ["d1"],
      heldAsPublished: 0,
    });
  });
});

describe("withdrawnRate", () => {
  it("sees an empty list as a mass withdrawal, above the threshold", () => {
    const rows = [stored(), stored({ id: "d2", year: 2024 }), stored({ id: "d3", year: 2020 })];
    const { withdrawn, heldAsPublished } = diffPublication(rows, evidence());
    expect(withdrawnRate(withdrawn.length, heldAsPublished)).toBe(1);
    expect(withdrawnRate(withdrawn.length, heldAsPublished)).toBeGreaterThan(MAX_WITHDRAWN_RATE);
  });

  it("stays under the threshold for an ordinary run, and is zero with nothing to judge", () => {
    expect(withdrawnRate(30, 5000)).toBeLessThan(MAX_WITHDRAWN_RATE);
    expect(withdrawnRate(0, 0)).toBe(0);
  });
});
