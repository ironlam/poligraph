import { db } from "@/lib/db";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { CONFIRMED_MENTION_WHERE } from "@/lib/factchecks/mention-review";
import {
  financialDeclarationVersion,
  isCurrentFinancialReference,
  isSelectableFinancialDeclaration,
} from "@/lib/factchecks/financial-context";
import type { DeclarationType } from "@/generated/prisma";

export interface FinancialReviewSubject {
  id: string;
  fullName: string;
  canValidate: boolean;
  declarations: Array<{
    id: string;
    type: DeclarationType;
    year: number;
    sourceUrl: string;
    selectable: boolean;
    version: string;
  }>;
  existing: {
    declarationIds: string[];
    topic: string;
    periodStartYear: number;
    periodEndYear: number;
    rationale: string;
    reviewedAt: string;
    stale: boolean;
  } | null;
}

/** Private, uncached editor. Existing references remain removable after a mention is withdrawn. */
export async function getFinancialContextReview(factCheckId: string) {
  const factCheck = await db.factCheck.findUnique({
    where: { id: factCheckId },
    select: {
      id: true,
      slug: true,
      title: true,
      claimText: true,
      sourceUrl: true,
      mentions: {
        where: {
          politician: PUBLIC_POLITICIAN_WHERE,
          OR: [{ isClaimant: true }, CONFIRMED_MENTION_WHERE],
        },
        select: { politicianId: true },
      },
      financialContexts: {
        select: {
          politicianId: true,
          declarationId: true,
          topic: true,
          periodStartYear: true,
          periodEndYear: true,
          rationale: true,
          reviewedAt: true,
          reviewedClaimText: true,
          reviewedHatvpUrl: true,
          reviewedPdfUrl: true,
          reviewedDeclarationType: true,
          reviewedDeclarationYear: true,
          declaration: {
            select: {
              id: true,
              politicianId: true,
              type: true,
              year: true,
              hatvpUrl: true,
              pdfUrl: true,
            },
          },
        },
        orderBy: { reviewedAt: "desc" },
      },
    },
  });
  if (!factCheck) return null;
  const eligible = new Set(factCheck.mentions.map((m) => m.politicianId));
  const ids = [
    ...new Set([...eligible, ...factCheck.financialContexts.map((c) => c.politicianId)]),
  ];
  const people = await db.politician.findMany({
    where: { id: { in: ids } },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: {
      id: true,
      fullName: true,
      declarations: {
        orderBy: [{ year: "desc" }, { type: "asc" }],
        take: 50,
        select: {
          id: true,
          politicianId: true,
          type: true,
          year: true,
          hatvpUrl: true,
          pdfUrl: true,
        },
      },
    },
  });
  const subjects: FinancialReviewSubject[] = people.map((p) => {
    const existing = factCheck.financialContexts.filter((c) => c.politicianId === p.id);
    const first = existing[0];
    return {
      id: p.id,
      fullName: p.fullName,
      canValidate: eligible.has(p.id),
      declarations: p.declarations.map((d) => ({
        id: d.id,
        type: d.type,
        year: d.year,
        sourceUrl: d.hatvpUrl,
        selectable: isSelectableFinancialDeclaration(d),
        version: financialDeclarationVersion(d),
      })),
      existing: first
        ? {
            declarationIds: existing.map((c) => c.declarationId),
            topic: first.topic,
            periodStartYear: first.periodStartYear,
            periodEndYear: first.periodEndYear,
            rationale: first.rationale,
            reviewedAt: first.reviewedAt.toISOString(),
            stale: existing.some(
              (c) => c.reviewedClaimText !== factCheck.claimText || !isCurrentFinancialReference(c)
            ),
          }
        : null,
    };
  });
  return {
    id: factCheck.id,
    slug: factCheck.slug,
    title: factCheck.title,
    claimText: factCheck.claimText,
    sourceUrl: factCheck.sourceUrl,
    subjects,
  };
}
