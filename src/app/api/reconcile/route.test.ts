import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
const searchPoliticianIdsByName = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  db: { politician: { findMany } },
}));

vi.mock("@/lib/search/politician-name", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search/politician-name")>()),
  searchPoliticianIdsByName,
}));

import { GET, POST } from "./route";

function row(id: string, fullName: string, birthDate: string | null, departmentCode: string) {
  return {
    id,
    publicId: `PG-${id}`,
    slug: id,
    fullName,
    birthDate: birthDate ? new Date(birthDate) : null,
    mandates: [{ type: "MAIRE", constituency: null, departmentCode }],
  };
}

const context = { params: Promise.resolve({}) };
const validQueries = { q0: { query: "Jane Doe", limit: 1 } };

function postRequest(body: string): NextRequest {
  return new NextRequest("http://localhost/api/reconcile", {
    method: "POST",
    body,
    headers: { "content-type": "application/json" },
  });
}

describe("POST /api/reconcile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findMany.mockResolvedValue([]);
    searchPoliticianIdsByName.mockResolvedValue({ ids: [], matchKind: "exact" });
  });

  it.each(["{invalid", ""])("retourne 400 pour le corps JSON invalide %j", async (body) => {
    const response = await POST(postRequest(body), context);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid JSON" });
    expect(findMany).not.toHaveBeenCalled();
  });

  it.each(["null", "[]"])(
    "retourne l'erreur de validation pour la valeur JSON incompatible %s",
    async (body) => {
      const response = await POST(postRequest(body), context);

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: "Invalid queries format" });
      expect(findMany).not.toHaveBeenCalled();
    }
  );

  it("conserve l'erreur de validation pour un objet au mauvais schéma", async () => {
    const response = await POST(
      postRequest(JSON.stringify({ queries: { q0: { query: "" } } })),
      context
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "Invalid queries format" });
    expect(findMany).not.toHaveBeenCalled();
  });

  it.each([
    ["l'enveloppe queries", { queries: validQueries }],
    ["la map directement à la racine", validQueries],
  ])("accepte %s", async (_label, body) => {
    const response = await POST(postRequest(JSON.stringify(body)), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ q0: { result: [] } });
    expect(searchPoliticianIdsByName).toHaveBeenCalledTimes(1);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("refuse un lot de plus de cinquante requêtes", async () => {
    const queries = Object.fromEntries(
      Array.from({ length: 51 }, (_, i) => [`q${i}`, { query: "Jane Doe" }])
    );

    const response = await POST(postRequest(JSON.stringify(queries)), context);

    expect(response.status).toBe(400);
    expect(searchPoliticianIdsByName).not.toHaveBeenCalled();
  });

  describe("homonymes", () => {
    beforeEach(() => {
      searchPoliticianIdsByName.mockResolvedValue({ ids: ["a", "b"], matchKind: "exact" });
      // Ordre de la base volontairement inverse de celui de la recherche.
      findMany.mockResolvedValue([
        row("b", "Olivier Faure", "1974-03-02", "07"),
        row("a", "Olivier Faure", "1968-08-18", "77"),
      ]);
    });

    async function reconcile(query: Record<string, unknown>) {
      const response = await POST(postRequest(JSON.stringify({ q0: query })), context);
      return (await response.json()).q0.result as Array<{ id: string; match: boolean }>;
    }

    it("ne tranche pas entre deux homonymes sans indice, dans l'ordre de la recherche", async () => {
      const result = await reconcile({ query: "FAURE Olivier" });

      expect(result.map((r) => [r.id, r.match])).toEqual([
        ["PG-a", false],
        ["PG-b", false],
      ]);
    });

    it("retient celui que la date de naissance désigne et le place en tête", async () => {
      const result = await reconcile({
        query: "Olivier Faure",
        properties: [{ pid: "birthDate", v: "1974-03-02" }],
      });

      expect(result.map((r) => [r.id, r.match])).toEqual([
        ["PG-b", true],
        ["PG-a", false],
      ]);
    });

    it("rattrape par la date de naissance la fiche qu'un deuxième prénom écartait", async () => {
      searchPoliticianIdsByName.mockResolvedValue({ ids: ["a"], matchKind: "exact" });
      findMany
        .mockResolvedValueOnce([{ id: "b" }])
        .mockResolvedValueOnce([
          row("a", "Camille Dominique Martin", "1980-01-01", "75"),
          row("b", "Camille Martin", "1974-03-02", "07"),
        ]);

      const result = await reconcile({
        query: "Camille Dominique Martin",
        properties: [{ pid: "birthDate", v: "1974-03-02" }],
      });

      expect(result.map((r) => [r.id, r.match])).toEqual([
        ["PG-b", true],
        ["PG-a", false],
      ]);
    });

    it("ne retient rien sans date de naissance quand la recherche atteint son plafond", async () => {
      const ids = Array.from({ length: 50 }, (_, i) => `p${i}`);
      searchPoliticianIdsByName.mockResolvedValue({ ids, matchKind: "exact" });
      findMany.mockResolvedValue([
        row("p0", "Olivier Faure", null, "77"),
        ...ids.slice(1).map((id) => row(id, "Olivier Faure-Dupont", null, "07")),
      ]);

      const result = await reconcile({ query: "Olivier Faure" });

      expect(result[0]).toMatchObject({ id: "PG-p0", match: false });
    });

    it("retient celui que le département désigne", async () => {
      const result = await reconcile({
        query: "Olivier Faure",
        limit: 1,
        properties: [{ pid: "department", v: "07" }],
      });

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({ id: "PG-b", match: true });
    });
  });
});

describe("GET /api/reconcile", () => {
  beforeEach(() => vi.clearAllMocks());

  it("conserve le 400 et le message du paramètre JSON invalide", async () => {
    const url = new URL("http://localhost/api/reconcile");
    url.searchParams.set("queries", "{invalid");

    const response = await GET(new NextRequest(url), context);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Invalid JSON in queries parameter",
    });
    expect(findMany).not.toHaveBeenCalled();
  });
});
