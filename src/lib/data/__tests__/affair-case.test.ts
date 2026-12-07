import { describe, expect, it, vi } from "vitest";

const { affairCaseFindUnique, affairCaseFindMany, cacheTag, cacheLife } = vi.hoisted(() => ({
  affairCaseFindUnique: vi.fn(),
  affairCaseFindMany: vi.fn(),
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));

vi.mock("next/cache", () => ({ cacheTag, cacheLife }));
vi.mock("@/lib/db", () => ({
  db: { affairCase: { findUnique: affairCaseFindUnique, findMany: affairCaseFindMany } },
}));

import {
  getPublicAffairCase,
  getPublicAffairCases,
  getPublicAffairCaseSlugs,
} from "../affair-case";

describe("getPublicAffairCase cache tags", () => {
  // The page stores members' names, photos and death dates: an admin edit of a politician
  // purges "politicians" only, so the dossier must carry that tag as well as "affairs".
  it("depends on both the affairs and the politicians tags", async () => {
    affairCaseFindUnique.mockResolvedValue(null);
    await getPublicAffairCase("dossier-test");
    const tags = cacheTag.mock.calls.flat();
    expect(tags).toContain("affairs");
    expect(tags).toContain("politicians");
  });
});

// One shared directory means the listing cannot diverge from public static paths.
describe("public affair case directory", () => {
  it("excludes single-fiche cases, sorts alphabetically and exposes no judicial status", async () => {
    affairCaseFindMany.mockResolvedValue([
      { slug: "z", title: "Zèbre", summary: null, _count: { affairs: 2 } },
      { slug: "hidden", title: "Brouillon", summary: null, _count: { affairs: 1 } },
      { slug: "a", title: "Affaire", summary: "x".repeat(200), _count: { affairs: 3 } },
    ]);
    expect(await getPublicAffairCases()).toEqual([
      { slug: "a", title: "Affaire", publicFicheCount: 3, indexable: true },
      { slug: "z", title: "Zèbre", publicFicheCount: 2, indexable: false },
    ]);
    expect(await getPublicAffairCaseSlugs()).toEqual(["a", "z"]);
    const query = affairCaseFindMany.mock.calls[0]![0];
    expect(query.select._count.select.affairs.where).toMatchObject({
      publicationStatus: "PUBLISHED",
      politician: { publicationStatus: "PUBLISHED" },
    });
  });
});
