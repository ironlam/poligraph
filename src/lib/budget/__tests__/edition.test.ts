import { afterEach, expect, it, vi } from "vitest";
import bundled from "@/data/budget/snapshot.json";
import { getBudgetEdition, quarterLabel } from "../edition";

vi.mock("next/server", () => ({ connection: async () => undefined }));
afterEach(() => vi.unstubAllGlobals());
it("sert la nouvelle édition sans déploiement", async () => {
  const latest = { ...bundled, asOf: "2030-01-02" };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(latest)));
  expect((await getBudgetEdition()).asOf).toBe(latest.asOf);
});
it.each([{}, { ...bundled, asOf: "2020-01-01" }, { ...bundled, debt: { quarters: [] } }])(
  "conserve l’édition livrée si la publication est invalide ou antérieure",
  async (body) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body)));
    expect(await getBudgetEdition()).toEqual(bundled);
  }
);
it("indique le trimestre des observations", () => {
  expect(quarterLabel("2026-Q2")).toBe("2e trimestre 2026");
});
