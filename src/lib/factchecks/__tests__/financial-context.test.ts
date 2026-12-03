import { describe, expect, it } from "vitest";
import {
  financialContextSchema,
  financialDeclarationVersion,
  isCurrentFinancialReference,
  isNominativeHatvpUrl,
} from "../financial-context";

const declaration = {
  id: "d1",
  politicianId: "subject",
  type: "INTERETS" as const,
  year: 2025,
  hatvpUrl: "https://www.hatvp.fr/pages_nominatives/personne",
  pdfUrl: "https://www.hatvp.fr/livraison/dossiers/personne.pdf",
};
const body = {
  action: "validate",
  politicianId: "subject",
  expectedReviewedAt: null,
  expectedClaimText: "Déclaration citée",
  confirmed: true,
  documents: [{ id: "d1", version: financialDeclarationVersion(declaration) }],
  topic: "REVENUS",
  periodStartYear: 2020,
  periodEndYear: 2024,
  rationale: "Revenus de la personne citée sur la période documentée.",
};

describe("financial reference validation", () => {
  it("requires a human acknowledgement, subject, document and explicit covered period", () => {
    expect(financialContextSchema.safeParse(body).success).toBe(true);
    for (const override of [
      { confirmed: false },
      { documents: [] },
      { rationale: "" },
      { periodStartYear: 2025, periodEndYear: 2024 },
      { topic: "ECONOMIE_BUDGET" },
      { politicianId: "" },
    ]) {
      expect(financialContextSchema.safeParse({ ...body, ...override }).success).toBe(false);
    }
    expect(
      financialContextSchema.safeParse({
        ...body,
        documents: [body.documents[0], body.documents[0]],
      }).success
    ).toBe(false);
  });
  it.each([
    "http://www.hatvp.fr/pages_nominatives/a",
    "https://hatvp.fr.evil.test/pages_nominatives/a",
    "https://evil.test/?hatvp.fr",
    "javascript:alert(1)",
    "https://www.hatvp.fr/consulter-les-declarations/",
    "https://user@hatvp.fr/pages_nominatives/a",
    "https://hatvp.fr:8443/pages_nominatives/a",
  ])("rejects unsafe or non-nominative source %s", (url) =>
    expect(isNominativeHatvpUrl(url)).toBe(false)
  );
  it("hides changed documents, unavailable files and reassigned declarations", () => {
    const row = {
      politicianId: "subject",
      reviewedHatvpUrl: declaration.hatvpUrl,
      reviewedPdfUrl: declaration.pdfUrl,
      reviewedDeclarationType: declaration.type,
      reviewedDeclarationYear: 2025,
      declaration,
    };
    expect(isCurrentFinancialReference(row)).toBe(true);
    for (const override of [
      { politicianId: "other" },
      { pdfUrl: null },
      { year: 2026 },
      { type: "PATRIMOINE_DEBUT_MANDAT" as const },
      { hatvpUrl: "https://hatvp.fr/pages_nominatives/other" },
    ]) {
      expect(
        isCurrentFinancialReference({ ...row, declaration: { ...declaration, ...override } })
      ).toBe(false);
    }
  });
});
