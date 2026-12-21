// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useLatestRequest, useRemoteSearch } from "@/hooks/useRemoteSearch";

/** A fetch whose answers are released by the test, in the order the test chooses. */
function controlledFetch() {
  const calls: {
    url: string;
    signal: AbortSignal;
    respond: (body: unknown, ok?: boolean) => void;
    fail: (error: unknown) => void;
  }[] = [];
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    return new Promise((resolve, reject) => {
      const signal = init!.signal!;
      signal.addEventListener("abort", () =>
        reject(new DOMException("The operation was aborted.", "AbortError"))
      );
      calls.push({
        url,
        signal,
        respond: (body, ok = true) =>
          resolve({ ok, status: ok ? 200 : 500, json: async () => body }),
        fail: reject,
      });
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

const buildUrl = (q: string) => `/api/search/test?q=${encodeURIComponent(q)}`;

function setup(initial: { query: string; enabled?: boolean; trim?: boolean } = { query: "" }) {
  const onSuccess = vi.fn();
  const onError = vi.fn();
  const onIdle = vi.fn();
  const hook = renderHook(
    (props: { query: string; enabled?: boolean; trim?: boolean }) =>
      useRemoteSearch<string[]>({ ...props, buildUrl, onSuccess, onError, onIdle }),
    { initialProps: initial }
  );
  return { ...hook, onSuccess, onError, onIdle };
}

const elapse = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useRemoteSearch", () => {
  it("n'applique que la réponse de la dernière frappe quand la première arrive en retard", async () => {
    const { calls } = controlledFetch();
    const { rerender, onSuccess } = setup({ query: "Mar" });
    await elapse(250);
    rerender({ query: "Marseille" });
    await elapse(250);
    expect(calls.map((c) => c.url)).toEqual([
      "/api/search/test?q=Mar",
      "/api/search/test?q=Marseille",
    ]);

    await act(async () => calls[1]!.respond(["Marseille"]));
    // The slow answer for "Mar" lands after the fast one for "Marseille".
    await act(async () => calls[0]!.respond(["Marmande", "Marseille"]));

    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledWith(["Marseille"], "Marseille");
  });

  it("écarte une réponse encore en décodage quand la frappe suivante arrive", async () => {
    let releaseJson: (body: string[]) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: () => new Promise<string[]>((resolve) => (releaseJson = resolve)),
      }))
    );
    const { rerender, onSuccess } = setup({ query: "Mar" });
    await elapse(250);
    rerender({ query: "Mars" });
    await act(async () => releaseJson(["Marmande"]));

    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("annule la requête en cours à la frappe suivante", async () => {
    const { calls } = controlledFetch();
    const { rerender, onError } = setup({ query: "Mar" });
    await elapse(250);
    expect(calls[0]!.signal.aborted).toBe(false);

    rerender({ query: "Mars" });
    await elapse(0);

    expect(calls[0]!.signal.aborted).toBe(true);
    expect(onError).not.toHaveBeenCalled();
  });

  it("annule la requête en cours au démontage", async () => {
    const { calls } = controlledFetch();
    const { unmount, onSuccess, onError } = setup({ query: "Mar" });
    await elapse(250);

    unmount();
    await act(async () => calls[0]!.respond(["Marmande"]));

    expect(calls[0]!.signal.aborted).toBe(true);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("attend le délai et ne lance qu'une requête pour une rafale de frappes", async () => {
    const { calls } = controlledFetch();
    const { rerender } = setup({ query: "Ma" });
    await elapse(100);
    rerender({ query: "Mar" });
    await elapse(100);
    rerender({ query: "Mars" });
    expect(calls).toHaveLength(0);

    await elapse(250);
    expect(calls.map((c) => c.url)).toEqual(["/api/search/test?q=Mars"]);
  });

  it("ne cherche pas sous la longueur minimale et le signale", async () => {
    const { fetchMock } = controlledFetch();
    const { rerender, result, onIdle } = setup({ query: "Ma" });
    expect(result.current.isLoading).toBe(true);
    onIdle.mockClear();

    rerender({ query: "M" });
    await elapse(250);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(onIdle).toHaveBeenCalledTimes(1);
    expect(result.current.isLoading).toBe(false);
  });

  it("ne cherche pas tant qu'il est désactivé", async () => {
    const { fetchMock } = controlledFetch();
    const { rerender } = setup({ query: "Mars", enabled: false });
    await elapse(250);
    expect(fetchMock).not.toHaveBeenCalled();

    rerender({ query: "Mars", enabled: true });
    await elapse(250);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("mesure et envoie le texte sans espaces quand trim est demandé", async () => {
    const { calls } = controlledFetch();
    const { rerender } = setup({ query: " M ", trim: true });
    await elapse(250);
    expect(calls).toHaveLength(0);

    rerender({ query: " Mars ", trim: true });
    await elapse(250);
    expect(calls.map((c) => c.url)).toEqual(["/api/search/test?q=Mars"]);
  });

  it("remonte une réponse en erreur et coupe le chargement", async () => {
    const { calls } = controlledFetch();
    const { result, onSuccess, onError } = setup({ query: "Mar" });
    await elapse(250);
    expect(result.current.isLoading).toBe(true);

    await act(async () => calls[0]!.respond({ error: "Too many requests" }, false));

    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]![1]).toBe("Mar");
    expect(result.current.isLoading).toBe(false);
  });

  it("garde le chargement tant que la dernière requête n'a pas répondu", async () => {
    const { calls } = controlledFetch();
    const { rerender, result } = setup({ query: "Mar" });
    await elapse(250);
    rerender({ query: "Mars" });
    await elapse(250);
    expect(result.current.isLoading).toBe(true);

    await act(async () => calls[1]!.respond(["Marseille"]));
    expect(result.current.isLoading).toBe(false);
  });
});

describe("useLatestRequest", () => {
  it("annule la requête précédente à chaque nouvel appel, et la dernière au démontage", () => {
    const { result, unmount } = renderHook(() => useLatestRequest());

    const first = result.current();
    expect(first.aborted).toBe(false);

    const second = result.current();
    expect(first.aborted).toBe(true);
    expect(second.aborted).toBe(false);

    unmount();
    expect(second.aborted).toBe(true);
  });
});
