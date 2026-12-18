import { afterEach, expect, it, vi } from "vitest";
import { marketFilter, searchMarkets, searchBuyers } from "../markets";
afterEach(() => vi.unstubAllGlobals());
it("distingue tous les établissements d’un SIREN d’un SIRET précis", () => {
  expect(marketFilter("212900195", "", "")).toBe('startswith(acheteur_id,"212900195")');
  expect(marketFilter("21290019500018", 'A "B"', "2025")).toBe(
    'acheteur_id="21290019500018" and search(objet,"A \\"B\\"") and year(datenotification)=2025'
  );
  expect(() => marketFilter("xxx", "", "")).toThrow();
});
it("garde les filtres à la page suivante et dans le téléchargement complet", async () => {
  const get = vi.fn().mockResolvedValue(Response.json({ total_count: 42, results: [] }));
  vi.stubGlobal("fetch", get);
  const result = await searchMarkets("212900195", "travaux", "2025", 2);
  const url = new URL(get.mock.calls[0]![0]);
  expect(url.searchParams.get("offset")).toBe("20");
  expect(new URL(result.csv).searchParams.get("where")).toBe(url.searchParams.get("where"));
  expect(url.searchParams.get("select")).toContain("recordid");
});
it("recherche la personne morale de la commune par son code INSEE", async () => {
  const get = vi.fn().mockResolvedValue(Response.json({ total_pages: 1, results: [] }));
  vi.stubGlobal("fetch", get);
  await searchBuyers("", "commune", 1, "29019");
  const url = new URL(get.mock.calls[0]![0]);
  expect(url.searchParams.get("code_commune")).toBe("29019");
  expect(url.searchParams.get("nature_juridique")).toContain("7210");
});
