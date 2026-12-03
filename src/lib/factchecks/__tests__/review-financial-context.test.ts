import { beforeEach, describe, expect, it, vi } from "vitest";
import { financialDeclarationVersion, type FinancialContextInput } from "../financial-context";
const h = vi.hoisted(() => ({
  factCheck: vi.fn(),
  existing: vi.fn(),
  mention: vi.fn(),
  declarations: vi.fn(),
  remove: vi.fn(),
  create: vi.fn(),
  audit: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: { $transaction: h.transaction } }));
import { reviewFinancialContext } from "../review-financial-context";
const declaration = {
  id: "d1",
  politicianId: "subject",
  type: "INTERETS" as const,
  year: 2025,
  hatvpUrl: "https://www.hatvp.fr/pages_nominatives/personne",
  pdfUrl: "https://www.hatvp.fr/livraison/dossiers/personne.pdf",
};
const input: FinancialContextInput = {
  action: "validate",
  politicianId: "subject",
  expectedReviewedAt: null,
  expectedClaimText: "Revenus personnels discutés",
  confirmed: true,
  documents: [{ id: "d1", version: financialDeclarationVersion(declaration) }],
  topic: "REVENUS",
  periodStartYear: 2020,
  periodEndYear: 2024,
  rationale: "Cette déclaration décrit les revenus personnels concernés.",
};
const meta = { ip: "127.0.0.1", userAgent: "test" };
beforeEach(() => {
  vi.clearAllMocks();
  h.transaction.mockImplementation(async (fn) =>
    fn({
      factCheck: { findUnique: h.factCheck },
      factCheckMention: { findFirst: h.mention },
      declaration: { findMany: h.declarations },
      factCheckFinancialContext: {
        findMany: h.existing,
        deleteMany: h.remove,
        createMany: h.create,
      },
      auditLog: { create: h.audit },
    })
  );
  h.factCheck.mockResolvedValue({ slug: "test", claimText: input.expectedClaimText });
  h.existing.mockResolvedValue([]);
  h.mention.mockResolvedValue({ id: "m1" });
  h.declarations.mockResolvedValue([declaration]);
  h.audit.mockResolvedValue({});
});
describe("reviewFinancialContext", () => {
  it("binds documents to the subject rather than assuming they belong to the claimant", async () => {
    const result = await reviewFinancialContext("fc", input, meta);
    expect(result.slug).toBe("test");
    expect(h.declarations).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ["d1"] }, politicianId: "subject" } })
    );
    expect(h.mention.mock.calls[0]![0].where).toMatchObject({
      factCheckId: "fc",
      politicianId: "subject",
      politician: { publicationStatus: "PUBLISHED" },
    });
    expect(h.create.mock.calls[0]![0].data[0]).toMatchObject({
      factCheckId: "fc",
      politicianId: "subject",
      declarationId: "d1",
      reviewedClaimText: input.expectedClaimText,
      reviewedHatvpUrl: declaration.hatvpUrl,
      reviewedBy: "admin",
    });
    expect(h.audit.mock.calls[0]![0].data).toMatchObject({
      entityType: "FactCheck",
      entityId: "fc",
      action: "UPDATE",
      ipAddress: meta.ip,
    });
    expect(h.transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "Serializable",
    });
  });
  it("refuses unavailable or another person's document before writing", async () => {
    h.declarations.mockResolvedValue([]);
    await expect(reviewFinancialContext("fc", input, meta)).rejects.toMatchObject({ status: 400 });
    expect(h.remove).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });
  it("refuses an unconfirmed subject", async () => {
    h.mention.mockResolvedValue(null);
    await expect(reviewFinancialContext("fc", input, meta)).rejects.toMatchObject({ status: 400 });
    expect(h.create).not.toHaveBeenCalled();
  });
  it("refuses a document changed since the editor was opened", async () => {
    h.declarations.mockResolvedValue([{ ...declaration, pdfUrl: declaration.pdfUrl + "-new" }]);
    await expect(reviewFinancialContext("fc", input, meta)).rejects.toMatchObject({ status: 409 });
    expect(h.create).not.toHaveBeenCalled();
  });
  it("refuses a claim changed since the editor was opened", async () => {
    h.factCheck.mockResolvedValue({ slug: "test", claimText: "Autre affirmation" });
    await expect(reviewFinancialContext("fc", input, meta)).rejects.toMatchObject({ status: 409 });
  });
  it("refuses a period beyond the document's publication", async () => {
    await expect(
      reviewFinancialContext("fc", { ...input, periodEndYear: 2026 }, meta)
    ).rejects.toMatchObject({ status: 400 });
    expect(h.create).not.toHaveBeenCalled();
  });
  it("rejects an obsolete editor revision without overwriting someone else's review", async () => {
    h.existing.mockResolvedValue([{ reviewedAt: new Date("2026-12-03T08:00:00Z") }]);
    await expect(reviewFinancialContext("fc", input, meta)).rejects.toMatchObject({ status: 409 });
    expect(h.remove).not.toHaveBeenCalled();
  });
  it("allows removal even if the subject's mention is no longer confirmed", async () => {
    await reviewFinancialContext(
      "fc",
      { action: "remove", politicianId: "subject", expectedReviewedAt: null },
      meta
    );
    expect(h.mention).not.toHaveBeenCalled();
    expect(h.remove).toHaveBeenCalledWith({
      where: { factCheckId: "fc", politicianId: "subject" },
    });
    expect(h.audit).toHaveBeenCalledOnce();
  });
  it("propagates an audit failure from inside the transaction", async () => {
    h.audit.mockRejectedValue(new Error("audit failure"));
    await expect(reviewFinancialContext("fc", input, meta)).rejects.toThrow("audit failure");
  });
});
