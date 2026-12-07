import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { invalidateEntity } from "@/lib/cache";
import { refreshProfilesForModeration } from "@/lib/politicians/profile-snapshot/moderation";
import { getRequestMeta } from "@/lib/security/audit";
import { withValidation } from "@/lib/security/validate";
import { enterFactcheckVerdictSchema } from "@/lib/security/schemas";
import { isPendingVerdict } from "@/lib/factchecks/pending-verdict";
import { isAllowedFactCheckSource } from "@/lib/api/public-contract";

/**
 * Enters the newsroom's verdict on a fact-check read from an RSS feed, which arrived without
 * one. The admin copies the statement and the verdict from the article: Poligraph relays the
 * newsroom's conclusion and never writes its own.
 *
 * Only a fact-check still waiting for its verdict is accepted here. One that already carries a
 * verdict came with it from the newsroom's own markup, and its rating is corrected through the
 * PATCH route, which leaves the newsroom's words untouched.
 */
export const POST = withAdminAuth(
  withValidation(enterFactcheckVerdictSchema, async (request, context, body) => {
    const { id } = await context.params;

    const factCheck = await db.factCheck.findUnique({
      where: { id },
      select: { id: true, verdict: true, source: true, publicationStatus: true },
    });
    if (!factCheck) {
      return NextResponse.json({ error: "Fact-check non trouvé" }, { status: 404 });
    }
    if (!isPendingVerdict(factCheck)) {
      return NextResponse.json(
        { error: "Ce fact-check porte déjà le verdict de sa rédaction." },
        { status: 409 }
      );
    }
    if (body.publish && !isAllowedFactCheckSource(factCheck.source)) {
      return NextResponse.json(
        { error: "Cette rédaction n'est pas dans la liste des sources publiables." },
        { status: 400 }
      );
    }

    let publicationStatus = factCheck.publicationStatus;
    if (body.publish) publicationStatus = "PUBLISHED";

    const data = {
      claimText: body.claimText,
      claimant: body.claimant || null,
      verdict: body.verdict,
      verdictRating: body.verdictRating,
      publicationStatus,
    };
    await db.factCheck.update({ where: { id }, data });

    const { ip, userAgent } = getRequestMeta(request);
    await db.auditLog.create({
      data: {
        action: "UPDATE",
        entityType: "FactCheck",
        entityId: id!,
        changes: {
          ...data,
          publicationStatus: { from: factCheck.publicationStatus, to: publicationStatus },
        },
        ipAddress: ip,
        userAgent,
      },
    });

    // A draft is on no public page: only a publication has caches and profiles to refresh.
    if (publicationStatus === "PUBLISHED") {
      invalidateEntity("factcheck");
      await refreshProfilesForModeration({ factCheckId: id! }, "admin:fact-check-verdict");
    }

    return NextResponse.json({ id, publicationStatus });
  })
);
