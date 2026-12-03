import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { getPublicFactCheckWhere, PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { CONFIRMED_MENTION_WHERE } from "@/lib/factchecks/mention-review";
import { isCurrentFinancialReference } from "@/lib/factchecks/financial-context";
import {
  FINANCIAL_CONTEXT_TOPICS,
  type FinancialContextTopic,
} from "@/config/factcheck-financial-context";
import type { DeclarationType } from "@/generated/prisma";

export interface PublicFinancialReference {
  subjectSlug: string;
  subjectName: string;
  topic: FinancialContextTopic;
  declarationType: DeclarationType;
  publicationYear: number;
  periodStartYear: number;
  periodEndYear: number;
  sourceUrl: string;
}

/** Independent of the claimant/author context and deliberately excluded from SEO predicates. */
export async function queryPublicFinancialContext(
  factCheckId: string
): Promise<PublicFinancialReference[]> {
  const row = await db.factCheck.findFirst({
    where: { id: factCheckId, ...getPublicFactCheckWhere() },
    select: {
      claimText: true,
      financialContexts: {
        where: {
          politician: {
            ...PUBLIC_POLITICIAN_WHERE,
            factCheckMentions: {
              some: { factCheckId, OR: [{ isClaimant: true }, CONFIRMED_MENTION_WHERE] },
            },
          },
        },
        orderBy: [
          { politician: { fullName: "asc" } },
          { declaration: { year: "desc" } },
          { declarationId: "asc" },
        ],
        select: {
          politicianId: true,
          topic: true,
          periodStartYear: true,
          periodEndYear: true,
          reviewedClaimText: true,
          reviewedHatvpUrl: true,
          reviewedPdfUrl: true,
          reviewedDeclarationType: true,
          reviewedDeclarationYear: true,
          politician: { select: { slug: true, fullName: true } },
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
      },
    },
  });
  if (!row) return [];
  return row.financialContexts
    .filter(
      (ref) =>
        ref.reviewedClaimText === row.claimText &&
        isCurrentFinancialReference(ref) &&
        (FINANCIAL_CONTEXT_TOPICS as readonly string[]).includes(ref.topic)
    )
    .map((ref) => ({
      subjectSlug: ref.politician.slug,
      subjectName: ref.politician.fullName,
      topic: ref.topic as FinancialContextTopic,
      declarationType: ref.declaration.type,
      publicationYear: ref.declaration.year,
      periodStartYear: ref.periodStartYear,
      periodEndYear: ref.periodEndYear,
      sourceUrl: ref.declaration.hatvpUrl,
    }));
}

export async function getPublicFinancialContext(factCheckId: string, slug: string) {
  "use cache";
  cacheTag(`factcheck:${slug}`, "factchecks", "politicians");
  cacheLife("synced");
  return queryPublicFinancialContext(factCheckId);
}
