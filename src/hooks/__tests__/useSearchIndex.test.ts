// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { resetCompareSearchIndexForTests, useSearchIndex } from "@/hooks/useSearchIndex";
import type { CompareSearchIndex } from "@/types/compare";

const deputes: CompareSearchIndex = {
  category: "deputes",
  politicians: [
    {
      slug: "jean-luc-melenchon",
      fullName: "Jean-Luc Mélenchon",
      photoUrl: null,
      partyShortName: "LFI",
      partyColor: null,
      mandateType: "DEPUTE",
    },
    {
      slug: "jean-dupont",
      fullName: "Jean Dupont",
      photoUrl: null,
      partyShortName: null,
      partyColor: null,
      mandateType: "DEPUTE",
    },
  ],
};

const fetchMock = vi.fn();

beforeEach(() => {
  resetCompareSearchIndexForTests();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function okResponse(body: unknown) {
  return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
}

describe("useSearchIndex (sélecteur de la page Comparer)", () => {
  it("ne télécharge rien avant le premier focus", () => {
    const { result } = renderHook(() => useSearchIndex("deputes"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.isReady).toBe(false);
  });

  it("charge seulement la catégorie affichée, une fois pour les deux sélecteurs", async () => {
    fetchMock.mockImplementation(() => okResponse(deputes));
    const a = renderHook(() => useSearchIndex("deputes"));
    const b = renderHook(() => useSearchIndex("deputes"));

    act(() => {
      a.result.current.ensureLoaded();
      b.result.current.ensureLoaded();
    });
    await waitFor(() => expect(a.result.current.isReady).toBe(true));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/compare/search-index?cat=deputes");
  });

  it("trouve chaque mot tapé sans tenir compte des accents ni de l'ordre", async () => {
    fetchMock.mockImplementation(() => okResponse(deputes));
    const { result } = renderHook(() => useSearchIndex("deputes"));
    act(() => result.current.ensureLoaded());
    await waitFor(() => expect(result.current.isReady).toBe(true));

    const slugs = (q: string, exclude?: string) =>
      result.current.search(q, exclude).map((r) => (r.kind === "politician" ? r.entry.slug : ""));

    expect(slugs("melenchon")).toEqual(["jean-luc-melenchon"]);
    expect(slugs("luc jean")).toEqual(["jean-luc-melenchon"]);
    expect(slugs("jean")).toEqual(["jean-luc-melenchon", "jean-dupont"]);
    // La personne déjà choisie de l'autre côté n'est pas reproposée.
    expect(slugs("jean", "jean-luc-melenchon")).toEqual(["jean-dupont"]);
    expect(slugs("j")).toEqual([]);
  });

  it("signale l'échec et réessaie au focus suivant", async () => {
    fetchMock.mockImplementationOnce(() => Promise.resolve({ ok: false, status: 500 }));
    const { result } = renderHook(() => useSearchIndex("deputes"));
    act(() => result.current.ensureLoaded());
    await waitFor(() => expect(result.current.hasFailed).toBe(true));

    fetchMock.mockImplementation(() => okResponse(deputes));
    act(() => result.current.ensureLoaded());
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.hasFailed).toBe(false);
  });
});
