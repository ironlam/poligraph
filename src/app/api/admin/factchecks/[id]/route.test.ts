import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    factCheck: { findUnique: h.findUnique, update: h.update },
    auditLog: { create: h.auditCreate },
  },
}));
vi.mock("@/lib/api/with-admin-auth", () => ({
  withAdminAuth: (handler: unknown) => handler,
}));
vi.mock("@/lib/cache", () => ({ invalidateEntity: vi.fn() }));
vi.mock("@/lib/politicians/profile-snapshot/moderation", () => ({
  refreshProfilesForModeration: vi.fn(),
}));
vi.mock("@/lib/politicians/profile-snapshot/request", () => ({
  resolveProfileTargets: vi.fn(),
}));

import { PATCH } from "./route";

const ctx = { params: Promise.resolve({ id: "fc1" }) };

function req(body: unknown) {
  return new NextRequest("https://poligraph.fr/api/admin/factchecks/fc1", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

const stored = { id: "fc1", title: "Titre", verdictRating: "UNVERIFIABLE" };

beforeEach(() => {
  vi.clearAllMocks();
  h.update.mockResolvedValue({ id: "fc1" });
});

describe("PATCH /api/admin/factchecks/[id], fact-check lu par flux sans verdict", () => {
  beforeEach(() => {
    h.findUnique.mockResolvedValue({ ...stored, verdict: "", publicationStatus: "DRAFT" });
  });

  it("refuse la publication tant que le verdict de la rédaction manque", async () => {
    const res = await PATCH(req({ publicationStatus: "PUBLISHED" }), ctx);
    expect(res.status).toBe(409);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("refuse un verdict normalisé seul, sans les mots de la rédaction", async () => {
    const res = await PATCH(req({ verdictRating: "FALSE" }), ctx);
    expect(res.status).toBe(409);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("laisse rejeter un article qui n'est pas une vérification", async () => {
    const res = await PATCH(req({ publicationStatus: "REJECTED" }), ctx);
    expect(res.status).toBe(200);
    expect(h.update.mock.calls[0]![0].data).toEqual({ publicationStatus: "REJECTED" });
  });
});

describe("PATCH /api/admin/factchecks/[id], fact-check portant son verdict", () => {
  it("publie et corrige le verdict normalisé comme avant", async () => {
    h.findUnique.mockResolvedValue({ ...stored, verdict: "Faux", publicationStatus: "DRAFT" });
    const res = await PATCH(req({ publicationStatus: "PUBLISHED", verdictRating: "FALSE" }), ctx);
    expect(res.status).toBe(200);
    expect(h.update.mock.calls[0]![0].data).toEqual({
      publicationStatus: "PUBLISHED",
      verdictRating: "FALSE",
    });
  });
});
