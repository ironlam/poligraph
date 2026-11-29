import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn().mockResolvedValue({}) }));
vi.mock("@/lib/db", () => ({ db: { searchQueryLog: { create } } }));

import { POST } from "./route";

const context = { params: Promise.resolve({}) };

function post(body: unknown, origin = "https://poligraph.fr") {
  return POST(
    new NextRequest("https://poligraph.fr/api/journal-recherche", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { host: "poligraph.fr", origin },
    }),
    context
  );
}

describe("POST journal des recherches", () => {
  beforeEach(() => create.mockClear());

  it("enregistre la requête pliée et le clic, sans rien qui identifie la personne", async () => {
    const response = await post({
      surface: "PALETTE",
      query: "Mélenchon",
      resultCount: 4,
      clickedCategory: "politicians",
      clickedPosition: 1,
    });

    expect(response.status).toBe(204);
    expect(create).toHaveBeenCalledWith({
      data: {
        surface: "PALETTE",
        query: "melenchon",
        resultCount: 4,
        clickedCategory: "politicians",
        clickedPosition: 1,
      },
    });
  });

  it("refuse une autre origine et une requête vide", async () => {
    expect(
      (await post({ surface: "PAGE", query: "ab", resultCount: 0 }, "https://x.fr")).status
    ).toBe(403);
    expect((await post({ surface: "PAGE", query: "%%", resultCount: 0 })).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("répond 204 tant que la table n'existe pas encore", async () => {
    create.mockRejectedValueOnce({
      meta: { driverAdapterError: { cause: { kind: "TableDoesNotExist" } } },
    });
    const response = await post({ surface: "PAGE", query: "odoul", resultCount: 2 });
    expect(response.status).toBe(204);
  });
});
