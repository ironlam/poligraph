import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  isAuthenticated: vi.fn(),
  findUnique: vi.fn(),
  auditCreate: vi.fn(),
  auditUpdate: vi.fn(),
  refresh: vi.fn(),
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ isAuthenticated: h.isAuthenticated }));
vi.mock("@/lib/db", () => ({
  db: {
    politician: { findUnique: h.findUnique },
    auditLog: { create: h.auditCreate, update: h.auditUpdate },
  },
}));
vi.mock("@/lib/politicians/profile-snapshot/refresh", () => ({
  refreshPoliticianProfile: h.refresh,
}));
vi.mock("next/cache", () => ({
  revalidateTag: h.revalidateTag,
  revalidatePath: h.revalidatePath,
}));

import { POST } from "./route";

function call(body: unknown = { politicianId: "pol_1" }) {
  return POST(
    new NextRequest("https://poligraph.fr/api/admin/cache/revalidate/profile", {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.1", "user-agent": "test-agent" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({}) }
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  h.isAuthenticated.mockResolvedValue(true);
  h.findUnique.mockResolvedValue({ slug: "slug-lu" });
  h.auditCreate.mockResolvedValue({ id: "audit_1" });
  h.refresh.mockImplementation(async (_id, _reason, { revalidate }) => {
    await revalidate("politician:slug-reconstruit");
    return { status: "updated" };
  });
});

describe("POST /api/admin/cache/revalidate/profile", () => {
  it("refuse un visiteur avant toute lecture", async () => {
    h.isAuthenticated.mockResolvedValue(false);
    expect((await call()).status).toBe(401);
    expect(h.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    { tags: ["politicians"] },
    { politicianId: "pol_1", path: "/politiques" },
    { politicianId: "../pol_1" },
    { politicianId: ["pol_1", "pol_2"] },
  ])("refuse %j avant toute lecture", async (body) => {
    expect((await call(body)).status).toBe(400);
    expect(h.findUnique).not.toHaveBeenCalled();
  });

  it("résout une fiche publique par identifiant et invalide exclusivement ses vues", async () => {
    const response = await call();
    expect(await response.json()).toEqual({ revalidated: true });
    expect(h.findUnique).toHaveBeenCalledExactlyOnceWith({
      where: { id: "pol_1", publicationStatus: "PUBLISHED" },
      select: { slug: true },
    });
    expect(h.refresh).toHaveBeenCalledExactlyOnceWith("pol_1", "admin:cache-fiche", {
      forceInvalidation: true,
      keepNonPublic: true,
      revalidate: expect.any(Function),
    });
    expect(h.revalidateTag).toHaveBeenCalledExactlyOnceWith("politician:slug-reconstruit", {
      expire: 0,
    });
    expect(h.revalidatePath.mock.calls.flat()).toEqual([
      "/politiques/slug-reconstruit/votes",
      "/politiques/slug-reconstruit/relations",
      "/politiques/slug-reconstruit/opengraph-image",
      "/api/politiques/slug-reconstruit",
      "/api/politiques/slug-reconstruit/votes",
      "/api/politiques/slug-reconstruit/affaires",
      "/api/politiques/slug-reconstruit/relations",
      "/api/politiques/slug-reconstruit/factchecks",
    ]);
    expect(h.auditCreate).toHaveBeenCalledWith({
      data: {
        action: "REFRESH_PROFILE",
        entityType: "Politician",
        entityId: "pol_1",
        changes: { status: "requested", slug: "slug-lu" },
        ipAddress: "203.0.113.1",
        userAgent: "test-agent",
      },
      select: { id: true },
    });
    expect(h.auditCreate.mock.invocationCallOrder[0]).toBeLessThan(
      h.refresh.mock.invocationCallOrder[0]!
    );
    expect(h.auditUpdate).toHaveBeenCalledWith({
      where: { id: "audit_1" },
      data: {
        changes: {
          status: "updated",
          slug: "slug-reconstruit",
          snapshotsWritten: 1,
          tagCount: 1,
          pathCount: 8,
          durationMs: expect.any(Number),
        },
      },
    });
  });

  it("répond 404 pour une fiche absente ou non publique sans lancer le recalcul", async () => {
    h.findUnique.mockResolvedValue(null);
    expect((await call()).status).toBe(404);
    expect(h.auditCreate).not.toHaveBeenCalled();
    expect(h.refresh).not.toHaveBeenCalled();
  });

  it.each(["not-public", "skipped-stale"])("ne signale pas de succès pour %s", async (status) => {
    h.refresh.mockResolvedValue({ status });
    expect((await call()).status).toBe(409);
    expect(h.revalidateTag).not.toHaveBeenCalled();
    expect(h.auditUpdate.mock.calls[0]![0].data.changes).toMatchObject({
      status,
      snapshotsWritten: 0,
    });
  });

  it.each(["recalcul", "invalidation"])(
    "trace un échec de %s et renvoie une erreur",
    async (phase) => {
      const error = new Error("indisponible");
      const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        if (phase === "recalcul") h.refresh.mockRejectedValue(error);
        else
          h.revalidateTag.mockImplementation(() => {
            throw error;
          });

        expect((await call()).status).toBe(500);
        expect(h.revalidatePath).not.toHaveBeenCalled();
        expect(h.auditUpdate.mock.calls[0]![0].data.changes).toMatchObject({
          status: "failed",
          snapshotsWritten: phase === "recalcul" ? 0 : 1,
          tagCount: 0,
          pathCount: 0,
        });
      } finally {
        errorLog.mockRestore();
      }
    }
  );
});
