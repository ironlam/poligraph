import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { db } from "@/lib/db";
import {
  refreshPoliticianProfile,
  type RefreshOutcome,
} from "@/lib/politicians/profile-snapshot/refresh";
import { getRequestMeta, withValidation } from "@/lib/security";
import { refreshPoliticianProfileSchema } from "@/lib/security/schemas/politician";

export const POST = withAdminAuth(
  withValidation(refreshPoliticianProfileSchema, async (request, _context, { politicianId }) => {
    const politician = await db.politician.findUnique({
      where: { id: politicianId, ...PUBLIC_POLITICIAN_WHERE },
      select: { slug: true },
    });
    if (!politician) {
      return NextResponse.json({ error: "Fiche publique non trouvée." }, { status: 404 });
    }

    const { ip, userAgent } = getRequestMeta(request);
    const started = performance.now();
    const audit = await db.auditLog.create({
      data: {
        action: "REFRESH_PROFILE",
        entityType: "Politician",
        entityId: politicianId,
        changes: { status: "requested", slug: politician.slug },
        ipAddress: ip,
        userAgent,
      },
      select: { id: true },
    });

    let tagCount = 0;
    let pathCount = 0;
    let snapshotsWritten = 0;
    let slug = politician.slug;
    const recordResult = (status: RefreshOutcome["status"] | "failed") =>
      db.auditLog.update({
        where: { id: audit.id },
        data: {
          changes: {
            status,
            slug,
            snapshotsWritten,
            tagCount,
            pathCount,
            durationMs: Math.round(performance.now() - started),
          },
        },
      });

    let result: RefreshOutcome;
    try {
      result = await refreshPoliticianProfile(politicianId, "admin:cache-fiche", {
        forceInvalidation: true,
        // If publication changes during this request, the moderation write owns the withdrawal.
        keepNonPublic: true,
        revalidate: (tag) => {
          // The refresh calls this after commit, with the slug from the rebuilt document.
          snapshotsWritten = 1;
          slug = tag.slice("politician:".length);
          if (slug === "gouvernements" || tag.length > 256 || !/^[A-Za-z0-9_-]+$/.test(slug)) {
            throw new Error("Slug de fiche incompatible avec le cache");
          }
          const profile = `/politiques/${slug}`;
          const api = `/api${profile}`;

          revalidateTag(tag, { expire: 0 });
          tagCount++;
          for (const path of [
            `${profile}/votes`,
            `${profile}/relations`,
            `${profile}/opengraph-image`,
            api,
            `${api}/votes`,
            `${api}/affaires`,
            `${api}/relations`,
            `${api}/factchecks`,
          ]) {
            revalidatePath(path);
            pathCount++;
          }
        },
      });
    } catch (error) {
      await recordResult("failed");
      throw error;
    }

    await recordResult(result.status);
    if (result.status === "not-public" || result.status === "skipped-stale") {
      return NextResponse.json(
        {
          error:
            result.status === "not-public"
              ? "Cette fiche n'est plus publique."
              : "Un autre recalcul s'est terminé entre-temps. Réessayez.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ revalidated: true });
  })
);
