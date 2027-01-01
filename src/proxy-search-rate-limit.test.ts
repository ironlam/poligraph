import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { buildRateLimitExceededResponse, getRateLimitTier } from "@/proxy";

describe("quota de la recherche présidentielle", () => {
  it("isole le quota de la page hybride de celui de son autocomplétion", () => {
    expect(getRateLimitTier("/elections/presidentielle-2027/recherche")).toBe("search");
    expect(getRateLimitTier("/api/elections/presidentielle-2027/recherche")).toBe("autocomplete");
  });

  it("réécrit une page limitée vers un état HTML sans exposer la réponse JSON de l'API", async () => {
    const reset = Date.now() + 30_000;
    const pageRequest = new NextRequest(
      "https://poligraph.fr/elections/presidentielle-2027/recherche?q=retraites"
    );
    const pageResponse = buildRateLimitExceededResponse(pageRequest, 30, reset);

    expect(pageResponse.status).toBe(429);
    expect(pageResponse.headers.get("content-type")).toBeNull();
    expect(pageResponse.headers.get("x-middleware-rewrite")).toBe(
      "https://poligraph.fr/elections/presidentielle-2027/recherche?q=retraites&limite=1"
    );

    const apiRequest = new NextRequest(
      "https://poligraph.fr/api/elections/presidentielle-2027/recherche?q=retraites"
    );
    const apiResponse = buildRateLimitExceededResponse(apiRequest, 30, reset);

    expect(apiResponse.status).toBe(429);
    expect(await apiResponse.json()).toEqual({ error: "Trop de requêtes. Réessayez plus tard." });
  });

  it("conserve le quota général pour les autres routes publiques", () => {
    expect(getRateLimitTier("/api/elections/presidentielle-2027/candidats")).toBe("general");
  });
});

describe("quota de la recherche de territoires", () => {
  it("applique le quota de recherche à la page de résultats rendue côté serveur", () => {
    expect(getRateLimitTier("/territoires/recherche")).toBe("search");
    expect(getRateLimitTier("/territoires")).toBeNull();
  });

  it("isole le quota des suggestions de celui de la page de résultats", () => {
    expect(getRateLimitTier("/api/search/territoires")).toBe("autocomplete");
    expect(getRateLimitTier("/api/search/communes")).toBe("search");
  });

  it("réécrit la page limitée vers un état HTML", () => {
    const request = new NextRequest("https://poligraph.fr/territoires/recherche?q=01300");
    const response = buildRateLimitExceededResponse(request, 30, Date.now() + 30_000);
    expect(response.status).toBe(429);
    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://poligraph.fr/territoires/recherche?q=01300&limite=1"
    );
  });
});

describe("journal des recherches", () => {
  it("reste hors du quota de recherche : un clic sur un résultat ne coûte pas une recherche", () => {
    expect(getRateLimitTier("/api/search/log")).toBe("general");
    expect(getRateLimitTier("/api/search/global")).toBe("search");
  });
});

describe("index local de la palette", () => {
  it("reste hors du quota de recherche : il se charge une fois par onglet, ce n'est pas une recherche", () => {
    expect(getRateLimitTier("/api/search/popular")).toBe("general");
  });
});

describe("quota des suggestions de votes", () => {
  it("isole les suggestions du quota de la recherche libre du listing", () => {
    expect(getRateLimitTier("/api/search/votes")).toBe("autocomplete");
    expect(getRateLimitTier("/api/search/parlement")).toBe("search");
  });
});

describe("quota du rapprochement de noms", () => {
  it("compte les lots à part, sans entamer le quota de la recherche", () => {
    expect(getRateLimitTier("/api/reconcile")).toBe("reconcile");
    expect(getRateLimitTier("/api/search/politicians")).toBe("search");
  });
});
