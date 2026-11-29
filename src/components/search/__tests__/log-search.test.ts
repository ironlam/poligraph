import { describe, expect, it } from "vitest";
import { clickedResult } from "../log-search";

const CATEGORIES = [
  { key: "politicians", results: [{ href: "/politiques/a" }, { href: "/politiques/b" }] },
  { key: "parties", results: [{ href: "/partis/c" }] },
];

describe("clickedResult", () => {
  it("compte le rang à travers les catégories affichées", () => {
    expect(clickedResult(CATEGORIES, "/partis/c")).toEqual({
      clickedCategory: "parties",
      clickedPosition: 3,
    });
  });

  it("n'invente rien pour un lien absent ou une catégorie inconnue", () => {
    expect(clickedResult(CATEGORIES, "/ailleurs")).toEqual({});
    expect(clickedResult([{ key: "inconnue", results: [{ href: "/x" }] }], "/x")).toEqual({});
  });
});
