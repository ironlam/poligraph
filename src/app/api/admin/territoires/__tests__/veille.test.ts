import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ isAuthenticated: vi.fn(), traiter: vi.fn() }));
vi.mock("@/lib/auth", () => ({ isAuthenticated: h.isAuthenticated }));
vi.mock("@/lib/territoires/veille-relecture", () => ({ traiterBrouillonVeille: h.traiter }));

import { POST } from "../veille/[id]/route";

const ctx = { params: Promise.resolve({ id: "e1" }) };
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest("http://localhost/api/admin/territoires/veille/e1", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...headers },
  });
const PUBLIER = { action: "PUBLIER", reviewedBy: "Lamine" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("VEILLE_TOKEN", "jeton-de-veille-".repeat(3));
  h.isAuthenticated.mockResolvedValue(true);
  h.traiter.mockResolvedValue({ ok: true, id: "e1" });
});

describe("POST /api/admin/territoires/veille/[id]", () => {
  it("refuse sans session admin, même avec le jeton de la veille", async () => {
    h.isAuthenticated.mockResolvedValue(false);
    const authorization = `Bearer ${process.env.VEILLE_TOKEN}`;
    expect((await POST(post(PUBLIER, { authorization }), ctx)).status).toBe(401);
    expect(h.traiter).not.toHaveBeenCalled();
  });

  it("refuse un corps invalide", async () => {
    expect((await POST(post({ ...PUBLIER, status: "PUBLISHED" }), ctx)).status).toBe(400);
    expect((await POST(post({ action: "REJETER" }), ctx)).status).toBe(400);
    expect(h.traiter).not.toHaveBeenCalled();
  });

  it("transmet l'action validée et renvoie le refus métier", async () => {
    expect((await POST(post(PUBLIER), ctx)).status).toBe(200);
    expect(h.traiter.mock.calls[0]?.slice(0, 2)).toEqual(["e1", PUBLIER]);
    h.traiter.mockResolvedValue({ ok: false, httpStatus: 409, message: "Rechargez la page." });
    const res = await POST(post(PUBLIER), ctx);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Rechargez la page." });
  });
});
