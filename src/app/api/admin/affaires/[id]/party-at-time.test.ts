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
vi.mock("@/lib/utils", () => ({ generateAffairSlug: vi.fn() }));
vi.mock("@/services/affairs/publish-guard", () => ({
  assertPublishable: vi.fn(),
  PublishGuardError: class PublishGuardError extends Error {},
  VERIFIED_BY_MODERATION: "Poligraph Moderation",
  PUBLISHED_STATUS: "PUBLISHED",
}));

import { PUT } from "./route";

const PS = { id: "party-ps", name: "Parti socialiste", shortName: "PS" };
const RPR = { id: "party-rpr", name: "Rassemblement pour la République", shortName: "RPR" };

const baseBody = {
  politicianId: "politician-1",
  title: "Affaire test",
  description: "Description",
  status: "CONDAMNATION_DEFINITIVE",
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

function partyWrite() {
  return h.tx.affair.updateMany.mock.calls[0]?.[0] as
    | { where: Record<string, unknown>; data: { partyAtTimeId: string | null } }
    | undefined;
}

function partyAudit() {
  return h.tx.auditLog.create.mock.calls.map((c) => c[0].data.changes);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.db.affair.findUnique.mockResolvedValue({
    id: "affair-1",
    politicianId: "politician-1",
    publicationStatus: "PUBLISHED",
    partyAtTimeId: PS.id,
    title: "Affaire test",
    slug: "affaire-test",
    sources: [],
    politician: { slug: "jean-test" },
  });
  h.db.politician.findUnique.mockResolvedValue({ slug: "jean-test" });
  h.db.party.findUnique.mockImplementation(
    async ({ where }: { where: { id: string } }) => [PS, RPR].find((p) => p.id === where.id) ?? null
  );
  h.tx.affair.update.mockResolvedValue({ id: "affair-1", title: "Affaire test" });
  h.tx.affair.updateMany.mockResolvedValue({ count: 1 });
});

describe("PUT admin affair, party at the time of the facts (#1626)", () => {
  it("keeps the stored party when the field is absent", async () => {
    const response = await put(baseBody);
    expect(response.status).toBe(200);
    expect(updateData()).not.toHaveProperty("partyAtTimeId");
    expect(partyWrite()).toBeUndefined();
    expect(partyAudit()).toEqual([]);
  });

  it("refuses a change without a justification, before any write", async () => {
    const response = await put({ ...baseBody, partyAtTimeId: RPR.id });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "PARTY_AT_TIME_JUSTIFICATION_REQUIRED" });
    expect(h.tx.affair.update).not.toHaveBeenCalled();
  });

  it("refuses a blank justification", async () => {
    const response = await put({
      ...baseBody,
      partyAtTimeId: RPR.id,
      partyAtTimeJustification: "   ",
    });
    expect(response.status).toBe(400);
    expect(h.tx.affair.update).not.toHaveBeenCalled();
  });

  it("corrects the party and audits previous value, new value and justification", async () => {
    const response = await put({
      ...baseBody,
      partyAtTimeId: RPR.id,
      partyAtTimeJustification: "Le Monde, 3 mars 1995 : élu RPR à la date des faits.",
    });
    expect(response.status).toBe(200);
    expect(partyWrite()).toEqual({
      where: { id: "affair-1", partyAtTimeId: PS.id },
      data: { partyAtTimeId: RPR.id },
    });
    // The person's own affiliation is never part of this write.
    expect(updateData()).not.toHaveProperty("currentPartyId");
    expect(partyAudit()).toEqual([
      {
        field: "partyAtTimeId",
        from: PS,
        to: RPR,
        justification: "Le Monde, 3 mars 1995 : élu RPR à la date des faits.",
      },
    ]);
  });

  it("removes the party with a justification", async () => {
    const response = await put({
      ...baseBody,
      partyAtTimeId: null,
      partyAtTimeJustification: "Aucune source ne rattache les faits à un parti.",
    });
    expect(response.status).toBe(200);
    expect(partyWrite()?.data.partyAtTimeId).toBeNull();
    expect(partyAudit()[0]).toMatchObject({ from: PS, to: null });
  });

  it("refuses with 409 and no audit when another edit changed the party meanwhile", async () => {
    h.tx.affair.updateMany.mockResolvedValue({ count: 0 });
    const response = await put({
      ...baseBody,
      partyAtTimeId: RPR.id,
      partyAtTimeJustification: "Source.",
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      code: "PARTY_AT_TIME_CONFLICT",
      error: expect.stringContaining("Rechargez la page"),
    });
    expect(partyAudit()).toEqual([]);
    expect(h.db.source.deleteMany).not.toHaveBeenCalled();
  });

  it("refuses with 409 when the form loaded a value that has since been corrected", async () => {
    // Stored value is PS; the form was opened when it was still empty.
    const response = await put({
      ...baseBody,
      partyAtTimeId: RPR.id,
      partyAtTimeExpectedId: null,
      partyAtTimeJustification: "Source.",
    });
    expect(response.status).toBe(409);
    expect(h.tx.affair.updateMany).not.toHaveBeenCalled();
    expect(h.tx.affair.update).not.toHaveBeenCalled();
  });

  it("accepts a change whose loaded value matches the stored one", async () => {
    const response = await put({
      ...baseBody,
      partyAtTimeId: RPR.id,
      partyAtTimeExpectedId: PS.id,
      partyAtTimeJustification: "Source.",
    });
    expect(response.status).toBe(200);
    expect(partyWrite()?.data.partyAtTimeId).toBe(RPR.id);
  });

  it("rejects an unknown party id", async () => {
    const response = await put({
      ...baseBody,
      partyAtTimeId: "party-ghost",
      partyAtTimeJustification: "Source.",
    });
    expect(response.status).toBe(404);
    expect(h.tx.affair.update).not.toHaveBeenCalled();
  });

  it("does not audit when the same party is sent back", async () => {
    const response = await put({ ...baseBody, partyAtTimeId: PS.id });
    expect(response.status).toBe(200);
    expect(updateData()).not.toHaveProperty("partyAtTimeId");
    expect(partyWrite()).toBeUndefined();
    expect(partyAudit()).toEqual([]);
  });
});
