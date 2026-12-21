// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bindAffairNavigationToHistory,
  readAffairNavigationEntryId,
  readAffairNavigationSnapshot,
  resolveAffairNavigation,
  saveAffairNavigation,
} from "../navigation-context";

afterEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "");
  vi.restoreAllMocks();
});
const href = "/affaires/test";
const params = new URLSearchParams();
describe("affair navigation context", () => {
  it("restores count and filters without adding anything to the href", () => {
    saveAffairNavigation(href, { retour: "certainty=ETABLI&evil=x", rn: "12" });
    expect(resolveAffairNavigation(href, params, readAffairNavigationSnapshot())).toEqual({
      retour: "certainty=ETABLI",
      rn: "12",
    });
  });
  it("falls back for a different fiche, corrupt, missing or expired storage", () => {
    const fallback = { retour: "", rn: null };
    saveAffairNavigation(href, { retour: "parti=test", rn: "12" });
    expect(
      resolveAffairNavigation("/affaires/another", params, readAffairNavigationSnapshot())
    ).toEqual(fallback);
    expect(resolveAffairNavigation(href, params, "invalid")).toEqual(fallback);
    expect(resolveAffairNavigation(href, params, null)).toEqual(fallback);
    expect(
      resolveAffairNavigation(
        href,
        params,
        JSON.stringify([{ href, retour: "parti=test", rn: "12", savedAt: 0 }]),
        null,
        1800001
      )
    ).toEqual(fallback);
  });
  it("preserves separate perimeters through back and forward navigation", () => {
    saveAffairNavigation(href, { retour: "parti=first", rn: "2" });
    saveAffairNavigation("/affaires/next", { retour: "parti=second", rn: "3" });
    expect(resolveAffairNavigation(href, params, readAffairNavigationSnapshot())).toEqual({
      retour: "parti=first",
      rn: "2",
    });
    expect(
      resolveAffairNavigation("/affaires/next", params, readAffairNavigationSnapshot())
    ).toEqual({ retour: "parti=second", rn: "3" });
  });
  it("keeps each history entry's perimeter when the same fiche is opened twice", () => {
    saveAffairNavigation(href, { retour: "parti=first", rn: "2" });
    bindAffairNavigationToHistory(href);
    const firstEntry = readAffairNavigationEntryId();
    // A new history entry for the second visit, as Next pushes on a soft navigation.
    window.history.pushState({}, "");
    saveAffairNavigation(href, { retour: "parti=second", rn: "3" });
    bindAffairNavigationToHistory(href);
    const secondEntry = readAffairNavigationEntryId();
    expect(firstEntry).not.toBeNull();
    expect(secondEntry).not.toBe(firstEntry);
    const snapshot = readAffairNavigationSnapshot();
    expect(resolveAffairNavigation(href, params, snapshot, firstEntry)).toEqual({
      retour: "parti=first",
      rn: "2",
    });
    expect(resolveAffairNavigation(href, params, snapshot, secondEntry)).toEqual({
      retour: "parti=second",
      rn: "3",
    });
  });
  it("prioritises historic shared URL parameters over storage", () => {
    saveAffairNavigation(href, { retour: "parti=old", rn: "12" });
    expect(
      resolveAffairNavigation(
        href,
        new URLSearchParams("retour=parti%3Dnew&rn=3"),
        readAffairNavigationSnapshot()
      )
    ).toEqual({ retour: "parti=new", rn: "3" });
  });
  it("continues navigation when storage is disabled", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("disabled");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("disabled");
    });
    expect(() => saveAffairNavigation(href, { retour: "", rn: null })).not.toThrow();
    expect(readAffairNavigationSnapshot()).toBeNull();
  });
});
