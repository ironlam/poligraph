import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ creer: vi.fn() }));

vi.mock("@/lib/territoires/veille", async (original) => ({
  ...(await original<typeof import("@/lib/territoires/veille")>()),
  creerBrouillonVeille: h.creer,
}));
vi.mock("@/lib/db", () => ({ db: {} }));

import { POST } from "../route";

const TOKEN = "jeton-de-veille-".repeat(3);
const CORPS = {
  territoryType: "REG",
  territoryCode: "53",
  occurredOn: "2026-11-20",
  sourceUrl: "https://www.ccomptes.fr/fr/publications/x",
  sourceLabel: "Chambre régionale des comptes Bretagne",
  evenement: { type: "SEANCE_CONSEIL" },
};

const appel = (body: unknown, authorization: string | null = `Bearer ${TOKEN}`) =>
  POST(
    new NextRequest("https://poligraph.fr/api/veille/evenements", {
      method: "POST",
      body: JSON.stringify(body),
      headers: authorization ? { authorization } : {},
    }),
    { params: Promise.resolve({}) }
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("VEILLE_TOKEN", TOKEN);
  vi.stubEnv("ADMIN_PASSWORD", "mot-de-passe-admin-".repeat(3));
  h.creer.mockResolvedValue({ statut: "CREE", id: "ev-1" });
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/veille/evenements", () => {
  it("crée un brouillon avec le jeton dédié", async () => {
    const response = await appel(CORPS);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: "ev-1", created: true, status: "DRAFT" });
    expect(h.creer).toHaveBeenCalledExactlyOnceWith(CORPS, expect.any(Object));
  });

  it("refuse sans jeton, avec un mauvais jeton ou avec le mot de passe admin", async () => {
    for (const authorization of [
      null,
      "Bearer autre",
      `Basic ${TOKEN}`,
      `Bearer ${process.env.ADMIN_PASSWORD}`,
    ]) {
      expect((await appel(CORPS, authorization)).status).toBe(401);
    }
    expect(h.creer).not.toHaveBeenCalled();
  });

  it("reste fermée si le secret est absent, trop court ou égal au mot de passe admin", async () => {
    for (const secret of ["", "court", process.env.ADMIN_PASSWORD!]) {
      vi.stubEnv("VEILLE_TOKEN", secret);
      expect((await appel(CORPS, `Bearer ${secret}`)).status).toBe(401);
    }
    expect(h.creer).not.toHaveBeenCalled();
  });

  it("refuse un corps qui porte un statut ou tout autre champ inconnu", async () => {
    expect((await appel({ ...CORPS, status: "PUBLISHED" })).status).toBe(400);
    expect((await appel({ ...CORPS, payload: {} })).status).toBe(400);
    expect(h.creer).not.toHaveBeenCalled();
  });

  it("répond 200 sans rien créer pour un fait déjà connu", async () => {
    h.creer.mockResolvedValueOnce({ statut: "DEJA_CONNU", id: "ev-0" });
    const response = await appel(CORPS);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "ev-0", created: false, status: "DRAFT" });
  });

  it("traduit chaque refus du service en code HTTP", async () => {
    for (const [statut, code] of [
      ["COUPEE", 503],
      ["TERRITOIRE_INCONNU", 422],
      ["SOURCE_REFUSEE", 422],
      ["PLAFOND", 429],
    ] as const) {
      h.creer.mockResolvedValueOnce({ statut });
      expect((await appel(CORPS)).status).toBe(code);
    }
  });
});
