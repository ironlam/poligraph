import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const { suggest } = vi.hoisted(() => ({ suggest: vi.fn() }));
vi.mock("@/lib/data/territoires-search", () => ({ suggestTerritoires: suggest }));
import { GET } from "./route";

const call = (query: string) =>
  GET(new NextRequest(`https://poligraph.fr/api/search/territoires${query}`), {
    params: Promise.resolve({}),
  });

describe("GET /api/search/territoires", () => {
  beforeEach(() =>
    suggest.mockReset().mockResolvedValue({ communes: [], departements: [], regions: [] })
  );

  it("renvoie chaque territoire avec l'adresse de sa page et interdit la mise en cache", async () => {
    suggest.mockResolvedValue({
      communes: [
        {
          inseeCode: "35288",
          name: "Saint-Malo",
          postalCodes: ["35400"],
          population: 46000,
          department: { code: "35", name: "Ille-et-Vilaine", slug: "ille-et-vilaine" },
        },
      ],
      departements: [
        { code: "42", name: "Loire", slug: "loire", regionName: "Auvergne-Rhône-Alpes" },
      ],
      regions: [{ code: "52", name: "Pays de la Loire", slug: "pays-de-la-loire" }],
    });
    const res = await call("?q=saint&publicationStatus=DRAFT");

    expect(suggest).toHaveBeenCalledWith("saint");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      communes: [
        {
          code: "35288",
          name: "Saint-Malo",
          postalCodes: ["35400"],
          departmentCode: "35",
          departmentName: "Ille-et-Vilaine",
          href: "/territoires/communes/saint-malo-35288",
        },
      ],
      departements: [
        {
          code: "42",
          name: "Loire",
          regionName: "Auvergne-Rhône-Alpes",
          href: "/territoires/departements/loire",
        },
      ],
      regions: [
        { code: "52", name: "Pays de la Loire", href: "/territoires/regions/pays-de-la-loire" },
      ],
    });
  });

  it("transmet une saisie absente comme vide, le lecteur se chargeant de la borner", async () => {
    const res = await call("");
    expect(suggest).toHaveBeenCalledWith("");
    expect(await res.json()).toEqual({ communes: [], departements: [], regions: [] });
  });
});
