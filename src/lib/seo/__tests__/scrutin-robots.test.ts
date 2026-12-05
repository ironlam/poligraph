import { describe, it, expect } from "vitest";
import {
  isIndexableScrutin,
  isSingleArticleTitle,
  scrutinRobotsMetadata,
  type ScrutinIndexSignals,
} from "../scrutin-robots";

/** A bare amendment scrutin: real ballots, no editorial decision attached. The shape
 *  that floods Coverage with "duplicate without user-selected canonical". */
const BARE_AMENDMENT: ScrutinIndexSignals = {
  type: "AMENDEMENT",
  totalVotes: 212,
  citizenImpact: null,
  isKeyVote: false,
  hasDossier: false,
  isSingleArticle: false,
};

/** An article vote with no dossier: an official title and a count, nothing else on the page. */
const BARE_ARTICLE: ScrutinIndexSignals = { ...BARE_AMENDMENT, type: "ARTICLE" };

describe("isIndexableScrutin", () => {
  it("excludes a bare amendment scrutin", () => {
    expect(isIndexableScrutin(BARE_AMENDMENT)).toBe(false);
  });

  it.each([
    ["the key-vote flag", { isKeyVote: true }],
    ["a citizen impact", { citizenImpact: "Vos cotisations augmentent de 0,3 point." }],
  ])("indexes an amendment carrying %s", (_label, signal) => {
    expect(isIndexableScrutin({ ...BARE_AMENDMENT, ...signal })).toBe(true);
  });

  // A vote solennel or a motion decides a text or the fate of a government, which is
  // documentary value on its own: no prose required.
  it.each(["FINAL", "MOTION", "AUTRE"] as const)("indexes a bare %s scrutin", (type) => {
    expect(isIndexableScrutin({ ...BARE_AMENDMENT, type })).toBe(true);
  });

  // An article vote carries no prose of its own: its page stands on the dossier block, or on
  // deciding the whole text when the article is the only one.
  it("excludes an article vote with neither a dossier nor a sole article", () => {
    expect(isIndexableScrutin(BARE_ARTICLE)).toBe(false);
  });

  it.each([
    ["a dossier", { hasDossier: true }],
    ["a sole article", { isSingleArticle: true }],
    ["the key-vote flag", { isKeyVote: true }],
    ["a citizen impact", { citizenImpact: "Le taux passe de 10 à 12 %." }],
  ])("indexes an article vote with %s", (_label, signal) => {
    expect(isIndexableScrutin({ ...BARE_ARTICLE, ...signal })).toBe(true);
  });

  // A dossier is not an editorial decision: it must not open the index to an amendment.
  it("keeps a bare amendment out even when it is attached to a dossier", () => {
    expect(isIndexableScrutin({ ...BARE_AMENDMENT, hasDossier: true, isSingleArticle: true })).toBe(
      false
    );
  });

  it("reads a sole article from the official title", () => {
    expect(isSingleArticleTitle("l'article unique de la proposition de loi visant à X")).toBe(true);
    expect(isSingleArticleTitle("l'article 5 du projet de loi de finances pour 2027")).toBe(false);
  });

  // Fail-open, like the commune-population and MAIRE-without-commune fallbacks: a missing
  // signal must never silently deindex a page.
  it("indexes a scrutin whose type is unknown", () => {
    expect(isIndexableScrutin({ ...BARE_AMENDMENT, type: null })).toBe(true);
  });

  it("treats blank citizen impact as absent", () => {
    expect(isIndexableScrutin({ ...BARE_AMENDMENT, citizenImpact: "   " })).toBe(false);
    expect(isIndexableScrutin({ ...BARE_AMENDMENT, citizenImpact: "" })).toBe(false);
  });

  // Vote data is a precondition, not one signal among several: a scrutin with no ballot
  // recorded has nothing to show whatever else it carries. Applies to every type, so a
  // vote solennel with no tally recorded stays out too.
  it.each([
    ["an amendment with the key-vote flag", { isKeyVote: true }],
    ["an amendment with a citizen impact", { citizenImpact: "Un impact." }],
    ["a vote solennel", { type: "FINAL" as const }],
  ])("excludes %s when no ballot was recorded", (_label, signal) => {
    expect(isIndexableScrutin({ ...BARE_AMENDMENT, totalVotes: 0, ...signal })).toBe(false);
  });

  // Guard against the calibration regressing to signals a generator fills in bulk. The
  // summary and the APPROVED policy title are deliberately absent from ScrutinIndexSignals
  // (measured on production data: keying on them withheld zero pages), so this is enforced
  // by the type, and this test documents why the fields are not there.
  it("exposes no signal a generator fills in bulk", () => {
    const keys = Object.keys(BARE_AMENDMENT).sort();
    expect(keys).toEqual([
      "citizenImpact",
      "hasDossier",
      "isKeyVote",
      "isSingleArticle",
      "totalVotes",
      "type",
    ]);
  });
});

describe("scrutinRobotsMetadata", () => {
  it("returns {} for an indexable scrutin so it inherits the site default", () => {
    expect(scrutinRobotsMetadata({ ...BARE_AMENDMENT, isKeyVote: true })).toEqual({});
  });

  it("returns noindex,follow for a bare one (links still pass equity)", () => {
    expect(scrutinRobotsMetadata(BARE_AMENDMENT)).toEqual({
      robots: { index: false, follow: true },
    });
  });
});
