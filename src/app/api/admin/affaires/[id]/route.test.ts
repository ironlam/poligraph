import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => {
  const tx = {
    affair: { update: vi.fn(), updateMany: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  return {
    tx,
    db: {
      affair: { findUnique: vi.fn(), findFirst: vi.fn() },
      politician: { findUnique: vi.fn() },
      party: { findUnique: vi.fn() },
      source: { deleteMany: vi.fn(), createMany: vi.fn() },
      auditLog: { create: vi.fn() },
      $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
    generateAffairSlug: vi.fn(),
  };
});

vi.mock("@/lib/db", () => ({ db: h.db }));
vi.mock("@/lib/api/with-admin-auth", () => ({ withAdminAuth: (handler: unknown) => handler }));
vi.mock("@/lib/cache", () => ({ invalidateEntity: vi.fn() }));
vi.mock("@/lib/politicians/profile-snapshot/request", () => ({ resolveProfileTargets: vi.fn() }));
vi.mock("@/lib/politicians/profile-snapshot/moderation", () => ({
  refreshProfilesForModeration: vi.fn(),
}));
vi.mock("@/services/affairs/monitoring/reconcile", () => ({ reconcileAffairMonitoring: vi.fn() }));
vi.mock("@/services/affairs/close-moderation-reviews", () => ({ closeModerationReviews: vi.fn() }));
vi.mock("@/lib/utils", () => ({ generateAffairSlug: h.generateAffairSlug }));
vi.mock("@/services/affairs/publish-guard", () => ({
  assertPublishable: vi.fn(),
  PublishGuardError: class PublishGuardError extends Error {},
  VERIFIED_BY_MODERATION: "Poligraph Moderation",
  PUBLISHED_STATUS: "PUBLISHED",
}));

import { PUT } from "./route";

const existingAffair = {
  id: "affair-1",
  politicianId: "politician-1",
  publicationStatus: "PUBLISHED",
  partyAtTimeId: null,
  title: "Affaire test",
  slug: "jean-test-affaire-test",
  politician: { slug: "jean-test" },
  sources: [],
};

const baseBody = {
  politicianId: "politician-1",
  title: "Affaire test",
  description: "Description",
  status: "ENQUETE_PRELIMINAIRE",
  category: "AUTRE",
  appeal: false,
  sources: [
    {
      url: "https://example.test/source",
      title: "Source",
      publisher: "Example",
      publishedAt: "2026-01-01",
    },
  ],
};

function put(body: Record<string, unknown>) {
  return PUT(
    new NextRequest("https://poligraph.fr/api/admin/affaires/affair-1", {
      method: "PUT",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    }),
    { params: Promise.resolve({ id: "affair-1" }) }
  );
}

function updateData() {
  return h.tx.affair.update.mock.calls[0]![0].data as Record<string, unknown>;
}

function auditChanges() {
  return h.db.auditLog.create.mock.calls[0]![0].data.changes as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.db.affair.findUnique.mockResolvedValue(existingAffair);
  h.db.affair.findFirst.mockResolvedValue(null);
  h.db.politician.findUnique.mockResolvedValue({ slug: "jean-test" });
  h.generateAffairSlug.mockImplementation(
    (politicianSlug: string, title: string) =>
      `${politicianSlug}-${title.toLowerCase().replace(/\s+/g, "-")}`
  );
  h.tx.affair.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    ...existingAffair,
    ...data,
  }));
});

describe("PUT admin affair politician guard", () => {
  it("rejects changing the politician of a published affair before writes", async () => {
    const response = await put({ ...baseBody, politicianId: "politician-2" });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      code: "PUBLISHED_AFFAIR_POLITICIAN_CHANGE_REQUIRES_DEDICATED_WORKFLOW",
    });
    expect(h.tx.affair.update).not.toHaveBeenCalled();
  });
});

describe("PUT admin affair slug stability", () => {
  it("keeps the slug when the title changes without the opt-in", async () => {
    const response = await put({ ...baseBody, title: "Affaire renommée" });

    expect(response.status).toBe(200);
    expect(h.generateAffairSlug).not.toHaveBeenCalled();
    const data = updateData();
    expect(data.title).toBe("Affaire renommée");
    expect(data).not.toHaveProperty("slug");
    expect(data).not.toHaveProperty("oldSlugs");
    expect(auditChanges()).not.toHaveProperty("slug");
  });

  it("regenerates the slug on opt-in and keeps the old one for the redirect", async () => {
    const response = await put({ ...baseBody, title: "Affaire renommée", regenerateSlug: true });

    expect(response.status).toBe(200);
    expect(h.generateAffairSlug).toHaveBeenCalledWith("jean-test", "Affaire renommée");
    const data = updateData();
    expect(data.slug).toBe("jean-test-affaire-renommée");
    expect(data.oldSlugs).toEqual({ push: "jean-test-affaire-test" });
    expect(auditChanges()).toMatchObject({
      title: "Affaire renommée",
      slug: { from: "jean-test-affaire-test", to: "jean-test-affaire-renommée" },
    });
  });

  it("suffixes a regenerated slug already taken by another affair", async () => {
    h.db.affair.findFirst.mockResolvedValueOnce({ id: "affair-2" }).mockResolvedValueOnce(null);

    await put({ ...baseBody, title: "Affaire renommée", regenerateSlug: true });

    expect(updateData().slug).toBe("jean-test-affaire-renommée-1");
  });

  it("records no redirect when the regenerated slug is unchanged", async () => {
    await put({ ...baseBody, regenerateSlug: true });

    expect(updateData()).not.toHaveProperty("oldSlugs");
  });

  it("still regenerates the slug when the politician of a draft changes", async () => {
    h.db.affair.findUnique.mockResolvedValue({ ...existingAffair, publicationStatus: "DRAFT" });
    h.db.politician.findUnique.mockResolvedValue({ slug: "marie-autre" });

    await put({ ...baseBody, politicianId: "politician-2" });

    expect(h.generateAffairSlug).toHaveBeenCalledWith("marie-autre", "Affaire test");
    const data = updateData();
    expect(data.slug).toBe("marie-autre-affaire-test");
    expect(data.oldSlugs).toEqual({ push: "jean-test-affaire-test" });
  });
});
