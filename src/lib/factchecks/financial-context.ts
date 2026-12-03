import { z } from "zod/v4";
import { FINANCIAL_CONTEXT_TOPICS } from "@/config/factcheck-financial-context";
import type { DeclarationType } from "@/generated/prisma";

const common = {
  politicianId: z.string().min(1).max(100),
  expectedReviewedAt: z.iso.datetime().nullable(),
};
export const financialContextSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("remove"), ...common }),
  z
    .object({
      action: z.literal("validate"),
      ...common,
      documents: z
        .array(z.object({ id: z.string().min(1).max(100), version: z.string().max(8000) }))
        .min(1)
        .max(10)
        .refine(
          (docs) => new Set(docs.map((d) => d.id)).size === docs.length,
          "Un document ne peut être retenu deux fois"
        ),
      expectedClaimText: z.string().min(1).max(20000),
      confirmed: z.literal(true),
      topic: z.enum(FINANCIAL_CONTEXT_TOPICS),
      periodStartYear: z.number().int().min(1900).max(2100),
      periodEndYear: z.number().int().min(1900).max(2100),
      rationale: z.string().trim().min(20).max(1000),
    })
    .refine((body) => body.periodStartYear <= body.periodEndYear, "Période inversée"),
]);
export type FinancialContextInput = z.infer<typeof financialContextSchema>;

/** An official nominative page, never an arbitrary URL or a generic HATVP search page. */
export function isNominativeHatvpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      ["www.hatvp.fr", "hatvp.fr"].includes(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.port &&
      /^\/pages_nominatives\/[^/]+\/?$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export type FinancialDeclaration = {
  id: string;
  politicianId: string;
  type: DeclarationType;
  year: number;
  hatvpUrl: string;
  pdfUrl: string | null;
};
export function isSelectableFinancialDeclaration(d: FinancialDeclaration): boolean {
  return isNominativeHatvpUrl(d.hatvpUrl) && Boolean(d.pdfUrl);
}

export function isCurrentFinancialReference(row: {
  politicianId: string;
  reviewedHatvpUrl: string;
  reviewedPdfUrl: string;
  reviewedDeclarationType: DeclarationType;
  reviewedDeclarationYear: number;
  declaration: FinancialDeclaration;
}): boolean {
  const d = row.declaration;
  return (
    d.politicianId === row.politicianId &&
    isSelectableFinancialDeclaration(d) &&
    d.hatvpUrl === row.reviewedHatvpUrl &&
    d.pdfUrl === row.reviewedPdfUrl &&
    d.type === row.reviewedDeclarationType &&
    d.year === row.reviewedDeclarationYear
  );
}

/** Optimistic version of the metadata actually shown to the reviewer, excluding sync timestamps. */
export function financialDeclarationVersion(d: FinancialDeclaration): string {
  return JSON.stringify([d.id, d.politicianId, d.type, d.year, d.hatvpUrl, d.pdfUrl]);
}
