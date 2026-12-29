import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { invalidateEntity } from "@/lib/cache";
import { createAffairSchema } from "@/lib/validations/affairs";
import { AffairCategory, PublicationStatus, AffairStatus } from "@/generated/prisma";
import { parsePagination } from "@/lib/api/pagination";
import { parsePublicId } from "@/lib/public-ids";
import { getRequestMeta } from "@/lib/security/audit";
import { withValidation } from "@/lib/security/validate";
import { createManualDraftAffair, resolveManualAffair } from "@/services/affairs/create-manual";

const VALID_PUB_STATUSES = new Set(Object.values(PublicationStatus));
const VALID_CATEGORIES = new Set(Object.values(AffairCategory));
const VALID_AFFAIR_STATUSES = new Set(Object.values(AffairStatus));

function validateEnum<T>(value: string | null, validSet: Set<T>): T | undefined {
  if (!value) return undefined;
  return validSet.has(value as T) ? (value as T) : undefined;
}

export const GET = withAdminAuth(async (request: NextRequest) => {
  const { searchParams } = new URL(request.url);
  const pubStatus = validateEnum(searchParams.get("publicationStatus"), VALID_PUB_STATUSES);
  const category = validateEnum(searchParams.get("category"), VALID_CATEGORIES);
  const status = validateEnum(searchParams.get("status"), VALID_AFFAIR_STATUSES);
  const search = searchParams.get("search");
  const hasEcli = searchParams.get("hasEcli");
  const moderation = searchParams.get("moderation");
  const { page, limit, skip } = parsePagination(searchParams);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {};
  if (pubStatus) where.publicationStatus = pubStatus;
  if (category) where.category = category;
  if (status) where.status = status;
  // Filtre sur les décisions rattachées, plus sur la colonne de l'affaire, qui n'est
  // plus alimentée (#545). « sans ECLI » signifie désormais « aucune décision
  // rattachée n'en porte », ce qui est la question que se pose réellement un
  // modérateur.
  if (hasEcli === "true") {
    where.courtDecisions = { some: { courtDecision: { ecli: { not: null } } } };
  }
  if (hasEcli === "false") {
    where.courtDecisions = { none: { courtDecision: { ecli: { not: null } } } };
  }
  if (moderation === "pending") {
    where.moderationReviews = { some: { appliedAt: null } };
  }
  const searchedId = search ? parsePublicId(search.trim().toUpperCase()) : null;
  if (searchedId?.entityType === "affair") {
    where.publicId = searchedId.publicId;
  } else if (search) {
    where.OR = [
      { title: { contains: search, mode: "insensitive" } },
      { politician: { fullName: { contains: search, mode: "insensitive" } } },
    ];
  }

  const [affairs, total, countDraft, countPublished, countRejected] = await Promise.all([
    db.affair.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        politician: {
          select: { id: true, fullName: true, slug: true, photoUrl: true, blobPhotoUrl: true },
        },
        sources: { select: { id: true, sourceType: true } },
        moderationReviews: {
          where: { appliedAt: null },
          orderBy: { createdAt: "desc" as const },
          take: 1,
          select: {
            id: true,
            recommendation: true,
            confidence: true,
            reasoning: true,
            suggestedTitle: true,
            suggestedDescription: true,
            suggestedStatus: true,
            suggestedCategory: true,
            issues: true,
            duplicateOfId: true,
          },
        },
      },
    }),
    db.affair.count({ where }),
    db.affair.count({ where: { publicationStatus: "DRAFT" } }),
    db.affair.count({ where: { publicationStatus: "PUBLISHED" } }),
    db.affair.count({ where: { publicationStatus: "REJECTED" } }),
  ]);

  return NextResponse.json({
    data: affairs,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    counts: {
      all: countDraft + countPublished + countRejected,
      DRAFT: countDraft,
      PUBLISHED: countPublished,
      REJECTED: countRejected,
    },
  });
});

export const POST = withAdminAuth(
  withValidation(createAffairSchema, async (request, _context, data) => {
    // Check politician exists
    const politician = await db.politician.findUnique({
      where: { id: data.politicianId },
      select: { id: true, slug: true },
    });

    if (!politician) {
      return NextResponse.json({ error: "Politique non trouvé" }, { status: 404 });
    }

    let resolution: Awaited<ReturnType<typeof resolveManualAffair>>;
    try {
      resolution = await resolveManualAffair(data, data.politicianId);
    } catch (error) {
      console.error("[admin/affaires] resolver failed:", error);
      return NextResponse.json(
        { error: "Le rapprochement n'a pas pu être enregistré. Réessayez la création." },
        { status: 503 }
      );
    }

    const affair = await createManualDraftAffair(
      data,
      politician,
      resolution,
      getRequestMeta(request)
    );

    invalidateEntity("affair");
    invalidateEntity("politician", politician.slug);

    return NextResponse.json(
      {
        affair,
        resolverWarning: resolution.warning,
        resolverDecisionId: resolution.decisionId,
      },
      { status: 201 }
    );
  })
);
