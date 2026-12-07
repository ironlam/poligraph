import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  auditCreate: vi.fn(),
  invalidateEntity: vi.fn(),
  refreshProfiles: vi.fn(),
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
vi.mock("@/lib/cache", () => ({ invalidateEntity: h.invalidateEntity }));
vi.mock("@/lib/politicians/profile-snapshot/moderation", () => ({
  refreshProfilesForModeration: h.refreshProfiles,
}));

import { POST } from "./route";

const ctx = { params: Promise.resolve({ id: "fc1" }) };

function req(body: unknown) {
  return new NextRequest("https://poligraph.fr/api/admin/factchecks/fc1/verdict", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

const entry = {
  claimText: "Les entreprises françaises sont les plus taxées au monde.",
  claimant: "Camille Durandal",
  verdict: "Plutôt faux",
  verdictRating: "MOSTLY_FALSE",
};

beforeEach(() => {
  vi.clearAllMocks();
  h.findUnique.mockResolvedValue({
    id: "fc1",
    verdict: "",
    source: "Libération",
    publicationStatus: "DRAFT",
  });
});

describe("POST /api/admin/factchecks/[id]/verdict", () => {
  it("enregistre la déclaration et le verdict de la rédaction, en brouillon par défaut", async () => {
    const res = await POST(req(entry), ctx);
    expect(res.status).toBe(200);

    expect(h.update.mock.calls[0]![0]).toEqual({
      where: { id: "fc1" },
      data: { ...entry, publicationStatus: "DRAFT" },
    });
    expect(h.auditCreate.mock.calls[0]![0].data).toMatchObject({
      action: "UPDATE",
      entityType: "FactCheck",
      entityId: "fc1",
    });
    // Nothing public changed: no cache to purge, no profile to recompute.
    expect(h.invalidateEntity).not.toHaveBeenCalled();
    expect(h.refreshProfiles).not.toHaveBeenCalled();
  });

  it("publie dans le même geste quand l'admin le demande, et rafraîchit le public", async () => {
    const res = await POST(req({ ...entry, publish: true }), ctx);
    expect(res.status).toBe(200);
    expect(h.update.mock.calls[0]![0].data.publicationStatus).toBe("PUBLISHED");
    expect(h.invalidateEntity).toHaveBeenCalledWith("factcheck");
    expect(h.refreshProfiles).toHaveBeenCalledTimes(1);
  });

  it("refuse de publier une rédaction hors de la liste publiable", async () => {
    h.findUnique.mockResolvedValue({
      id: "fc1",
      verdict: "",
      source: "Snopes",
      publicationStatus: "DRAFT",
    });
    const res = await POST(req({ ...entry, publish: true }), ctx);
    expect(res.status).toBe(400);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("ne réécrit pas le verdict qu'une rédaction a fourni elle-même", async () => {
    h.findUnique.mockResolvedValue({
      id: "fc1",
      verdict: "Faux",
      source: "TF1 Info",
      publicationStatus: "PUBLISHED",
    });
    const res = await POST(req(entry), ctx);
    expect(res.status).toBe(409);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("refuse un verdict sans déclaration, sans mots de la rédaction ou hors de l'échelle", async () => {
    for (const body of [
      { ...entry, claimText: "court" },
      { ...entry, verdict: "" },
      { ...entry, verdictRating: "PARTLY" },
      { claimText: entry.claimText, verdict: entry.verdict },
    ]) {
      const res = await POST(req(body), ctx);
      expect(res.status).toBe(400);
    }
    expect(h.update).not.toHaveBeenCalled();
  });

  it("répond 404 pour un fact-check inconnu, sans rien écrire", async () => {
    h.findUnique.mockResolvedValue(null);
    const res = await POST(req(entry), ctx);
    expect(res.status).toBe(404);
    expect(h.update).not.toHaveBeenCalled();
    expect(h.auditCreate).not.toHaveBeenCalled();
  });
});
