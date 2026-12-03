import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ findFirst: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { factCheck: { findFirst: h.findFirst } } }));
vi.mock("next/cache", () => ({ cacheTag: h.cacheTag, cacheLife: h.cacheLife }));
import {
  getPublicFinancialContext,
  queryPublicFinancialContext,
} from "../factcheck-financial-context";
const declaration = {
  id: "d1",
  politicianId: "subject",
  type: "INTERETS",
  year: 2025,
  hatvpUrl: "https://www.hatvp.fr/pages_nominatives/personne",
  pdfUrl: "document.pdf",
};
const reference = {
  politicianId: "subject",
  topic: "REVENUS",
  periodStartYear: 2020,
  periodEndYear: 2024,
  reviewedClaimText: "Revenus personnels",
  reviewedHatvpUrl: declaration.hatvpUrl,
  reviewedPdfUrl: declaration.pdfUrl,
  reviewedDeclarationType: declaration.type,
  reviewedDeclarationYear: 2025,
  declaration,
  politician: { slug: "personne", fullName: "Personne concernée" },
};
beforeEach(() => {
  vi.clearAllMocks();
  h.findFirst.mockResolvedValue({
    claimText: "Revenus personnels",
    financialContexts: [reference],
  });
});
describe("public financial context", () => {
  it("requires a public fact-check, public subject and still-confirmed mention", async () => {
    await queryPublicFinancialContext("fc");
    const query = h.findFirst.mock.calls[0]![0];
    expect(query.where).toMatchObject({
      id: "fc",
      publicationStatus: "PUBLISHED",
      source: { in: expect.arrayContaining(["AFP Factuel"]) },
    });
    expect(query.select.financialContexts.where.politician).toMatchObject({
      publicationStatus: "PUBLISHED",
      factCheckMentions: { some: { factCheckId: "fc" } },
    });
    expect(query.select.financialContexts.select).not.toHaveProperty("rationale");
    expect(query.select.financialContexts.select.declaration.select).not.toHaveProperty("details");
  });
  it("publishes only reference labels and periods, never amounts or internal review notes", async () => {
    expect(await queryPublicFinancialContext("fc")).toEqual([
      {
        subjectSlug: "personne",
        subjectName: "Personne concernée",
        topic: "REVENUS",
        declarationType: "INTERETS",
        publicationYear: 2025,
        periodStartYear: 2020,
        periodEndYear: 2024,
        sourceUrl: declaration.hatvpUrl,
      },
    ]);
  });
  it("hides references after the claim or the source changes", async () => {
    h.findFirst.mockResolvedValue({
      claimText: "Affirmation modifiée",
      financialContexts: [reference],
    });
    expect(await queryPublicFinancialContext("fc")).toEqual([]);
    h.findFirst.mockResolvedValue({
      claimText: "Revenus personnels",
      financialContexts: [{ ...reference, declaration: { ...declaration, pdfUrl: null } }],
    });
    expect(await queryPublicFinancialContext("fc")).toEqual([]);
  });
  it("returns nothing for a withdrawn fact-check", async () => {
    h.findFirst.mockResolvedValue(null);
    expect(await queryPublicFinancialContext("fc")).toEqual([]);
  });
  it("shares the detail tag for immediate targeted withdrawal", async () => {
    await getPublicFinancialContext("fc", "test");
    expect(h.cacheTag.mock.calls.flat()).toContain("factcheck:test");
    expect(h.cacheLife).toHaveBeenCalledWith("synced");
  });
});
