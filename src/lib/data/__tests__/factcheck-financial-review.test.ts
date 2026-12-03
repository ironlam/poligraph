import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ factCheck: vi.fn(), people: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: { factCheck: { findUnique: h.factCheck }, politician: { findMany: h.people } },
}));
import { getFinancialContextReview } from "../factcheck-financial-review";
const declaration = {
  id: "d1",
  politicianId: "subject",
  type: "INTERETS",
  year: 2025,
  hatvpUrl: "https://www.hatvp.fr/pages_nominatives/personne",
  pdfUrl: "file.pdf",
};
beforeEach(() => {
  vi.clearAllMocks();
  h.factCheck.mockResolvedValue({
    id: "fc",
    slug: "test",
    title: "Fact-check",
    claimText: "Affirmation",
    sourceUrl: "source",
    mentions: [{ politicianId: "subject" }],
    financialContexts: [],
  });
  h.people.mockResolvedValue([
    { id: "subject", fullName: "Personne concernée", declarations: [declaration] },
  ]);
});
describe("private financial reference editor", () => {
  it("offers confirmed subjects with bounded metadata only", async () => {
    const result = await getFinancialContextReview("fc");
    expect(result?.subjects[0]).toMatchObject({
      id: "subject",
      canValidate: true,
      existing: null,
      declarations: [{ id: "d1", selectable: true }],
    });
    expect(h.people.mock.calls[0]![0].select.declarations.take).toBe(50);
    expect(h.people.mock.calls[0]![0].select.declarations.select).not.toHaveProperty("details");
  });
  it("keeps withdrawn subjects accessible for removal, but blocks new validation", async () => {
    h.factCheck.mockResolvedValue({
      id: "fc",
      slug: "test",
      title: "Fact-check",
      claimText: "Affirmation modifiée",
      mentions: [],
      financialContexts: [
        {
          politicianId: "subject",
          declarationId: "d1",
          topic: "REVENUS",
          periodStartYear: 2020,
          periodEndYear: 2024,
          rationale: "Justification interne",
          reviewedAt: new Date("2026-01-01"),
          reviewedClaimText: "Ancienne affirmation",
          reviewedHatvpUrl: declaration.hatvpUrl,
          reviewedPdfUrl: declaration.pdfUrl,
          reviewedDeclarationType: "INTERETS",
          reviewedDeclarationYear: 2025,
          declaration,
        },
      ],
    });
    expect((await getFinancialContextReview("fc"))?.subjects[0]).toMatchObject({
      canValidate: false,
      existing: { stale: true, declarationIds: ["d1"] },
    });
  });
  it("returns null for a missing fact-check", async () => {
    h.factCheck.mockResolvedValue(null);
    expect(await getFinancialContextReview("missing")).toBeNull();
  });
});
