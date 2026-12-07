import { describe, expect, it } from "vitest";
import {
  FEATURED_AFFAIR_CASES,
  isIndexableAffairCaseDirectory,
  pickFeaturedAffairCases,
} from "../affair-case-directory";

const c = (slug: string, publicFicheCount: number, indexable = false) => ({
  slug,
  title: slug,
  publicFicheCount,
  indexable,
});

describe("pickFeaturedAffairCases", () => {
  it("keeps the landing bounded whatever the number of cases", () => {
    const many = Array.from({ length: 250 }, (_, i) => c(`d${i}`, 2 + (i % 7)));
    expect(pickFeaturedAffairCases(many)).toHaveLength(FEATURED_AFFAIR_CASES);
  });

  it("features the cases with the most public fiches, ties in directory order", () => {
    const featured = pickFeaturedAffairCases([c("a", 2), c("b", 5), c("c", 3), c("d", 5)]);
    expect(featured.map((x) => x.slug)).toEqual(["b", "d", "c"]);
  });

  it("does not reorder the directory it reads", () => {
    const directory = [c("a", 2), c("b", 5)];
    pickFeaturedAffairCases(directory);
    expect(directory.map((x) => x.slug)).toEqual(["a", "b"]);
  });

  it("returns every case when there are fewer than the limit", () => {
    expect(pickFeaturedAffairCases([c("a", 2)])).toHaveLength(1);
  });
});

describe("isIndexableAffairCaseDirectory", () => {
  it("indexes the directory once one case page is indexable", () => {
    expect(isIndexableAffairCaseDirectory([c("a", 2), c("b", 3, true)])).toBe(true);
  });
  it("keeps a directory of thin cases, or an empty one, out of the index", () => {
    expect(isIndexableAffairCaseDirectory([c("a", 2)])).toBe(false);
    expect(isIndexableAffairCaseDirectory([])).toBe(false);
  });
});
