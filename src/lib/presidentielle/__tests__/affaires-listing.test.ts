import { describe, expect, it } from "vitest";
import {
  PRESIDENTIAL_AFFAIRS_PATH,
  buildPresidentialAffairsHref,
  PRESIDENTIAL_AFFAIRS_VIEW_PATH,
  parsePresidentialAffairsPage,
  parsePresidentialAffairsSegments,
  parsePresidentialAffairsSort,
  presidentialAffairsRewritePath,
} from "../affaires-listing";
import { PRESIDENTIAL_AFFAIRS_FILTER_KEYS } from "@/lib/seo/listing-filters";

describe("buildPresidentialAffairsHref", () => {
  it("garde l'adresse nue pour l'état par défaut, la seule indexable", () => {
    expect(buildPresidentialAffairsHref({ candidat: null, tri: "recentes", page: 1 })).toBe(
      PRESIDENTIAL_AFFAIRS_PATH
    );
  });

  it("conserve filtre et tri dans la pagination", () => {
    expect(
      buildPresidentialAffairsHref({ candidat: "jean-dupont", tri: "anciennes", page: 2 })
    ).toBe(`${PRESIDENTIAL_AFFAIRS_PATH}?candidat=jean-dupont&tri=anciennes&page=2`);
  });

  it("n'écrit que des clés déclarées dans le périmètre noindex", () => {
    const url = new URL(
      buildPresidentialAffairsHref({ candidat: "x", tri: "candidat", page: 3 }),
      "https://poligraph.fr"
    );
    for (const key of url.searchParams.keys()) {
      if (key === "page") continue;
      expect(PRESIDENTIAL_AFFAIRS_FILTER_KEYS as readonly string[]).toContain(key);
    }
  });
});

describe("parsers", () => {
  it("retombe sur le tri par défaut pour une valeur inconnue", () => {
    expect(parsePresidentialAffairsSort("gravite")).toBe("recentes");
    expect(parsePresidentialAffairsSort(undefined)).toBe("recentes");
    expect(parsePresidentialAffairsSort("candidat")).toBe("candidat");
  });

  it("refuse les pages non entières ou négatives", () => {
    expect(parsePresidentialAffairsPage("2abc")).toBe(1);
    expect(parsePresidentialAffairsPage("-1")).toBe(1);
    expect(parsePresidentialAffairsPage("3")).toBe(3);
  });
});

describe("presidentialAffairsRewritePath", () => {
  const rewrite = (query: string) =>
    presidentialAffairsRewritePath(PRESIDENTIAL_AFFAIRS_PATH, new URLSearchParams(query));

  it("laisse la liste nue, page 1 et paramètres de suivi compris, à la page statique", () => {
    expect(rewrite("")).toBeNull();
    expect(rewrite("page=1")).toBeNull();
    expect(rewrite("utm_source=x")).toBeNull();
    expect(presidentialAffairsRewritePath("/affaires", new URLSearchParams("tri=anciennes"))).toBe(
      null
    );
  });

  it("envoie chaque vue vers son segment interne", () => {
    expect(rewrite("candidat=jean-dupont&tri=anciennes&page=2")).toBe(
      `${PRESIDENTIAL_AFFAIRS_VIEW_PATH}/jean-dupont/anciennes/2`
    );
    expect(rewrite("page=3")).toBe(`${PRESIDENTIAL_AFFAIRS_VIEW_PATH}/tous/recentes/3`);
    expect(rewrite("tri=candidat")).toBe(`${PRESIDENTIAL_AFFAIRS_VIEW_PATH}/tous/candidat/1`);
  });

  // Each distinct segment is an ISR entry: a query must not be able to create unbounded ones.
  it("ramène toute valeur arbitraire à un segment borné", () => {
    expect(rewrite("tri=gravite")).toBe(`${PRESIDENTIAL_AFFAIRS_VIEW_PATH}/tous/recentes/1`);
    expect(rewrite("page=999")).toBe(`${PRESIDENTIAL_AFFAIRS_VIEW_PATH}/tous/recentes/1`);
    expect(rewrite("candidat=../admin")).toBe(`${PRESIDENTIAL_AFFAIRS_VIEW_PATH}/tous/recentes/1`);
    expect(rewrite(`candidat=${"a".repeat(101)}`)).toBe(
      `${PRESIDENTIAL_AFFAIRS_VIEW_PATH}/tous/recentes/1`
    );
  });

  it("relit les segments qu'il écrit, et rien d'autre", () => {
    expect(parsePresidentialAffairsSegments("tous", "recentes", "1")).toEqual({
      candidat: null,
      tri: "recentes",
      page: 1,
    });
    expect(parsePresidentialAffairsSegments("jean-dupont", "anciennes", "2")).toEqual({
      candidat: "jean-dupont",
      tri: "anciennes",
      page: 2,
    });
    expect(parsePresidentialAffairsSegments("tous", "gravite", "1")).toBeNull();
    expect(parsePresidentialAffairsSegments("tous", "recentes", "0")).toBeNull();
    expect(parsePresidentialAffairsSegments("Jean Dupont", "recentes", "1")).toBeNull();
  });
});
