import { afterEach, describe, expect, it, vi } from "vitest";
import { VEILLE_PORTAILS } from "@/config/veille-portails";
import { fetchLignesPortail } from "../portail-donnees";

const fiche = VEILLE_PORTAILS[0]!;
const page = (n: number) =>
  new Response(JSON.stringify({ results: Array.from({ length: n }, () => ({})) }));

afterEach(() => vi.unstubAllGlobals());

describe("fetchLignesPortail", () => {
  it("lit les pages jusqu'à la dernière, sur le portail de la fiche et sans suivre de redirection", async () => {
    const appel = vi.fn().mockResolvedValueOnce(page(100)).mockResolvedValueOnce(page(12));
    vi.stubGlobal("fetch", appel);
    expect(await fetchLignesPortail(fiche, "2026-10-01")).toHaveLength(112);
    expect(new URL(appel.mock.calls[1]?.[0]).searchParams.get("offset")).toBe("100");
    expect(new URL(appel.mock.calls[0]?.[0]).host).toBe(fiche.portail);
    expect(appel.mock.calls[0]?.[1]).toMatchObject({ redirect: "error" });
  });

  it("refuse une lecture tronquée plutôt que de rendre des lignes partielles", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => page(100))
    );
    await expect(fetchLignesPortail(fiche, "2020-01-01")).rejects.toThrow(/fenêtre à réduire/);
  });

  it("refuse une fiche hors liste, une réponse en erreur et un corps inattendu", async () => {
    const appel = vi.fn();
    vi.stubGlobal("fetch", appel);
    await expect(fetchLignesPortail({ ...fiche }, "2026-10-01")).rejects.toThrow(/hors liste/);
    expect(appel).not.toHaveBeenCalled();
    appel.mockResolvedValueOnce(new Response("", { status: 503 }));
    await expect(fetchLignesPortail(fiche, "2026-10-01")).rejects.toThrow(/503/);
    appel.mockResolvedValueOnce(new Response(JSON.stringify({ error: "x" })));
    await expect(fetchLignesPortail(fiche, "2026-10-01")).rejects.toThrow(/inattendue/);
  });
});
