import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { withValidation } from "@/lib/security/validate";
import { moderateAffairSchema } from "@/lib/security/schemas/affair";
import { invalidateEntity, invalidateAffectedPoliticians } from "@/lib/cache";
import { closeModerationReviews } from "@/services/affairs/close-moderation-reviews";
import { refreshProfilesForModeration } from "@/lib/politicians/profile-snapshot/moderation";
import { resolveProfileTargets } from "@/lib/politicians/profile-snapshot/request";
import {
  assertPublishable,
  PublishGuardError,
  VERIFIED_BY_MODERATION,
  PUBLISHED_STATUS,
} from "@/services/affairs/publish-guard";
import type { PublicationStatus } from "@/generated/prisma";
import type { z } from "zod/v4";

type ModerateBody = z.infer<typeof moderateAffairSchema>;

const ACTION_TO_STATUS: Record<Exclude<ModerateBody["action"], "publish">, PublicationStatus> = {
  exclude: "EXCLUDED",
  reject: "REJECTED",
  archive: "ARCHIVED",
};

// ─── GET: list pending moderation reviews ───────────────────────────

export const GET = withAdminAuth(async () => {
  const reviews = await db.moderationReview.findMany({
    where: { appliedAt: null },
    include: {
      affair: {
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          category: true,
          publicationStatus: true,
          politician: {
            select: {
              fullName: true,
              photoUrl: true,
              slug: true,
            },
          },
          sources: {
            select: {
              id: true,
              sourceType: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const stats = {
    total: reviews.length,
    publish: reviews.filter((r) => r.recommendation === "PUBLISH").length,
    reject: reviews.filter((r) => r.recommendation === "REJECT").length,
    needsReview: reviews.filter((r) => r.recommendation === "NEEDS_REVIEW").length,
  };

  return NextResponse.json({ reviews, stats });
});

// ─── POST: moderate affairs by changing publication status ───────────

export const POST = withAdminAuth(
  withValidation(moderateAffairSchema, async (_request, _context, body: ModerateBody) => {
    const { ids, action } = body;

    // Capture affected politicians before mutating, so their profiles
    // (tagged `politician:<slug>`) are invalidated too (not just "affairs").
    const affected = await db.affair.findMany({
      where: { id: { in: ids } },
      select: { id: true, publicationStatus: true, politician: { select: { slug: true } } },
    });
    const politicianSlugs = affected.map((a) => a.politician.slug);

    if (action === "publish") {
      // RGPD art. 10 : la publication passe par le guard, qui exige sources
      // + rattachements validés et écrit verifiedAt/verifiedBy atomiquement.
      const published: string[] = [];
      const failed: Array<{ id: string; reasons: string[] }> = [];

      for (const id of ids) {
        try {
          await assertPublishable(id, { verifiedBy: VERIFIED_BY_MODERATION });
          published.push(id);
        } catch (err) {
          if (err instanceof PublishGuardError) {
            failed.push({ id, reasons: err.reasons.map((r) => r.message) });
          } else {
            throw err;
          }
        }
      }

      if (published.length > 0) {
        await db.auditLog.createMany({
          data: published.map((id) => ({
            action: "UPDATE" as const,
            entityType: "Affair",
            entityId: id,
            changes: {
              publicationStatus: PUBLISHED_STATUS,
              moderationAction: action,
              verifiedBy: VERIFIED_BY_MODERATION,
            },
          })),
        });
        // La décision est prise : les revues en attente de ces affaires n'ont
        // plus rien à trancher. Sans ça la file « à modérer » grossit d'une
        // ligne à chaque publication.
        await closeModerationReviews(published, VERIFIED_BY_MODERATION);
        invalidateEntity("affair");
        invalidateAffectedPoliticians(politicianSlugs);
        await refreshProfilesForModeration({ affairIds: published }, "admin:affaires-publiées");
      }

      return NextResponse.json({ updated: published.length, failed });
    }

    const publicationStatus = ACTION_TO_STATUS[action];

    // Profiles showing one of these affairs right now: unpublishing it is the privacy-critical
    // case that stays synchronous even on a large batch. Resolved before the write.
    const publishedIds = affected
      .filter((a) => a.publicationStatus === "PUBLISHED")
      .map((a) => a.id);
    const privacyCriticalPoliticianIds =
      publishedIds.length > 0 ? await resolveProfileTargets({ affairIds: publishedIds }) : [];

    const result = await db.affair.updateMany({
      where: { id: { in: ids } },
      data: { publicationStatus },
    });

    await db.auditLog.createMany({
      data: ids.map((id) => ({
        action: "UPDATE" as const,
        entityType: "Affair",
        entityId: id,
        changes: { publicationStatus, moderationAction: action },
      })),
    });

    await closeModerationReviews(ids, VERIFIED_BY_MODERATION);

    invalidateEntity("affair");
    invalidateAffectedPoliticians(politicianSlugs);
    await refreshProfilesForModeration({ affairIds: ids }, `admin:affaires-${action}`, {
      privacyCriticalPoliticianIds,
    });

    return NextResponse.json({ updated: result.count });
  })
);
