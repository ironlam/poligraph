import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({
  politician: vi.fn(),
  findAffair: vi.fn(),
  createAffair: vi.fn(),
  linkDecision: vi.fn(),
  audit: vi.fn(),
  resolve: vi.fn(),
  transaction: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  db: {
    politician: { findUnique: h.politician },
    affair: { findUnique: h.findAffair, create: h.createAffair },
    affairPoliticianDecision: { update: h.linkDecision },
    auditLog: { create: h.audit },
    $transaction: h.transaction,
  },
}));
vi.mock("@/lib/auth", () => ({ isAuthenticated: async () => true }));
vi.mock("@/lib/cache", () => ({ invalidateEntity: h.invalidate }));
vi.mock("@/lib/affair-matching", () => ({ resolveAffairPolitician: h.resolve }));

import { POST } from "../route";

const politicianId = "cmkjtm1eq000b9lv5anfquwro";
const affair = {
  id: "cmx78leo0000908l6v2oqm5hi",
  title: "Dossier documenté",
  sources: [],
  politician: { fullName: "Personne Test" },
};
const resolution = {
  decisionId: "cmx78mi6u000c08l66bebqz4d",
  judgment: "SAME",
  topCandidateId: politicianId,
};
const body = {
  politicianId,
  title: "Dossier documenté",
  description: "Description sourcée",
  category: "AUTRE",
  status: "ENQUETE_PRELIMINAIRE",
  sources: [
    {
      url: "https://www.lemonde.fr/article",
      title: "Source",
      publisher: "Le Monde",
      publishedAt: "2026-12-03",
      sourceType: "PRESSE",
    },
  ],
};
const ctx = { params: Promise.resolve({}) };
const request = () =>
  new NextRequest("https://poligraph.test/api/admin/affaires", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  h.politician.mockResolvedValue({ id: politicianId, slug: "personne-test" });
  h.findAffair.mockResolvedValue(null);
  h.resolve.mockResolvedValue(resolution);
  h.createAffair.mockResolvedValue(affair);
  h.linkDecision.mockResolvedValue({});
  h.audit.mockResolvedValue({});
  h.transaction.mockImplementation(async (fn) =>
    fn({
      affair: { create: h.createAffair, findUnique: h.findAffair },
      affairPoliticianDecision: { update: h.linkDecision },
      auditLog: { create: h.audit },
    })
  );
});

describe("création manuelle et traçabilité du résolveur", () => {
  it.each(["SAME", "UNDECIDED", "NO_MATCH"])(
    "lie la décision %s au brouillon sans la valider automatiquement",
    async (judgment) => {
      h.resolve.mockResolvedValue({ ...resolution, judgment });
      const res = await POST(request(), ctx);
      expect(res.status).toBe(201);
      expect(h.transaction).toHaveBeenCalledOnce();
      expect(h.createAffair).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            publicationStatus: "DRAFT",
            involvement: "MENTIONED_ONLY",
          }),
        })
      );
      expect(h.linkDecision).toHaveBeenCalledWith({
        where: { id: resolution.decisionId },
        data: { affairId: affair.id },
      });
      expect(h.audit).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            entityId: affair.id,
            changes: expect.objectContaining({ resolverDecisionId: resolution.decisionId }),
          }),
        })
      );
    }
  );

  it("isole deux créations identiques pour ne pas déplacer une ancienne décision", async () => {
    await POST(request(), ctx);
    await POST(request(), ctx);
    const refs = h.resolve.mock.calls.map(([input]) => input.metadata.sourceRef);
    expect(refs[0]).toMatch(/^admin:manual:/);
    expect(refs[0]).not.toBe(refs[1]);
  });

  it("conserve le désaccord du résolveur pour la revue humaine", async () => {
    h.resolve.mockResolvedValue({ ...resolution, topCandidateId: "cmkjtm89x001i9lv543xmi66t" });
    const res = await POST(request(), ctx);
    expect(res.status).toBe(201);
    expect(h.linkDecision).toHaveBeenCalledWith({
      where: { id: resolution.decisionId },
      data: { affairId: affair.id, judgment: "MANUAL_OVERRIDE", chosenPoliticianId: politicianId },
    });
    expect((await res.json()).resolverWarning).toBeTruthy();
  });

  it("ne crée aucune affaire si le résolveur échoue", async () => {
    h.resolve.mockRejectedValue(new Error("indisponible"));
    const res = await POST(request(), ctx);
    expect(res.status).toBe(503);
    expect(h.createAffair).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("ne répond pas succès si la liaison transactionnelle échoue", async () => {
    h.linkDecision.mockRejectedValue(new Error("écriture refusée"));
    const res = await POST(request(), ctx);
    expect(res.status).toBe(500);
    expect(h.transaction).toHaveBeenCalledOnce();
    expect(h.invalidate).not.toHaveBeenCalled();
  });
});
