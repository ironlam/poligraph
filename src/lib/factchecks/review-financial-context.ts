import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { CONFIRMED_MENTION_WHERE } from "./mention-review";
import {
  isSelectableFinancialDeclaration,
  financialDeclarationVersion,
  type FinancialContextInput,
} from "./financial-context";
import type { RequestMeta } from "@/lib/security/audit";

export class FinancialContextError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404 | 409
  ) {
    super(message);
  }
}

/** Review the subject, period and exact source documents together, with an atomic audit record. */
export async function reviewFinancialContext(
  factCheckId: string,
  body: FinancialContextInput,
  meta: RequestMeta
) {
  try {
    return await db.$transaction(
      async (tx) => {
        const factCheck = await tx.factCheck.findUnique({
          where: { id: factCheckId },
          select: { slug: true, claimText: true },
        });
        if (!factCheck) throw new FinancialContextError("Fact-check non trouvé", 404);
        const existing = await tx.factCheckFinancialContext.findMany({
          where: { factCheckId, politicianId: body.politicianId },
          orderBy: { reviewedAt: "desc" },
        });
        const currentVersion = existing[0]?.reviewedAt.toISOString() ?? null;
        if (currentVersion !== body.expectedReviewedAt) {
          throw new FinancialContextError(
            "Ces références ont changé. Rechargez la page avant de les modifier.",
            409
          );
        }
        const reviewedAt = new Date();
        if (body.action === "validate") {
          if (body.expectedClaimText !== factCheck.claimText)
            throw new FinancialContextError(
              "La déclaration vérifiée a changé. Rechargez la page.",
              409
            );
          const mention = await tx.factCheckMention.findFirst({
            where: {
              factCheckId,
              politicianId: body.politicianId,
              politician: PUBLIC_POLITICIAN_WHERE,
              OR: [{ isClaimant: true }, CONFIRMED_MENTION_WHERE],
            },
            select: { id: true },
          });
          if (!mention)
            throw new FinancialContextError(
              "La personne doit avoir une mention confirmée sur ce fact-check.",
              400
            );
          const declarations = await tx.declaration.findMany({
            where: { id: { in: body.documents.map((d) => d.id) }, politicianId: body.politicianId },
            select: {
              id: true,
              politicianId: true,
              type: true,
              year: true,
              hatvpUrl: true,
              pdfUrl: true,
            },
          });
          if (
            declarations.length !== body.documents.length ||
            declarations.some((d) => !isSelectableFinancialDeclaration(d))
          ) {
            throw new FinancialContextError(
              "Retenez uniquement des documents disponibles appartenant à cette personne, avec une fiche HATVP nominative.",
              400
            );
          }
          if (
            declarations.some(
              (d) =>
                body.documents.find((expected) => expected.id === d.id)?.version !==
                financialDeclarationVersion(d)
            )
          ) {
            throw new FinancialContextError(
              "Un document a changé. Rechargez la page avant de valider.",
              409
            );
          }
          if (declarations.some((d) => body.periodEndYear > d.year)) {
            throw new FinancialContextError(
              "La période retenue ne peut pas dépasser l’année de publication d’un document.",
              400
            );
          }
          await tx.factCheckFinancialContext.deleteMany({
            where: { factCheckId, politicianId: body.politicianId },
          });
          await tx.factCheckFinancialContext.createMany({
            data: declarations.map((d) => ({
              factCheckId,
              politicianId: body.politicianId,
              declarationId: d.id,
              topic: body.topic,
              periodStartYear: body.periodStartYear,
              periodEndYear: body.periodEndYear,
              rationale: body.rationale,
              reviewedAt,
              reviewedBy: "admin",
              reviewedClaimText: factCheck.claimText,
              reviewedHatvpUrl: d.hatvpUrl,
              reviewedPdfUrl: d.pdfUrl!,
              reviewedDeclarationType: d.type,
              reviewedDeclarationYear: d.year,
            })),
          });
        } else {
          await tx.factCheckFinancialContext.deleteMany({
            where: { factCheckId, politicianId: body.politicianId },
          });
        }
        await tx.auditLog.create({
          data: {
            action: "UPDATE",
            entityType: "FactCheck",
            entityId: factCheckId,
            changes: {
              financialContext: {
                subjectId: body.politicianId,
                before: JSON.parse(JSON.stringify(existing)),
                after: body,
              },
            },
            ipAddress: meta.ip,
            userAgent: meta.userAgent,
          },
        });
        return {
          slug: factCheck.slug,
          reviewedAt: body.action === "validate" ? reviewedAt.toISOString() : null,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ["P2034", "P2002"].includes(error.code)
    ) {
      throw new FinancialContextError(
        "Ces références ont changé. Rechargez la page avant de les modifier.",
        409
      );
    }
    throw error;
  }
}
