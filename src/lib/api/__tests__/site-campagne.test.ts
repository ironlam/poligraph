import { afterEach, describe, expect, it, vi } from "vitest";
import { estAdresseDuSite, lireTexteSiteCampagne } from "@/lib/api/site-campagne";

describe("estAdresseDuSite", () => {
  const origine = "https://www.exemple.fr";

  it("accepts the registered host over https, with or without www", () => {
    expect(estAdresseDuSite("https://exemple.fr/sitemap.xml", origine)).toBe(true);
    expect(estAdresseDuSite("https://www.exemple.fr/programme", origine)).toBe(true);
  });

  it("refuses another host, plain http, a port or a private address", () => {
    expect(estAdresseDuSite("https://cdn.exemple.fr/sitemap.xml", origine)).toBe(false);
    expect(estAdresseDuSite("https://exemple.fr.evil.test/", origine)).toBe(false);
    expect(estAdresseDuSite("http://exemple.fr/sitemap.xml", origine)).toBe(false);
    expect(estAdresseDuSite("https://exemple.fr:8443/", origine)).toBe(false);
    expect(estAdresseDuSite("https://127.0.0.1/", origine)).toBe(false);
  });
});

describe("lireTexteSiteCampagne", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("never fetches an address outside the registered site", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(
      await lireTexteSiteCampagne("https://169.254.169.254/latest", "https://exemple.fr")
    ).toBe(null);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
