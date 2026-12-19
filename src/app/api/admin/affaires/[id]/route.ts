import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { invalidateEntity } from "@/lib/cache";
import { closeModerationReviews } from "@/services/affairs/close-moderation-reviews";
import { reconcileAffairMonitoring } from "@/services/affairs/monitoring/reconcile";
import { refreshProfilesForModeration } from "@/lib/politicians/profile-snapshot/moderation";
import { resolveProfileTargets } from "@/lib/politicians/profile-snapshot/request";
import { generateAffairSlug } from "@/lib/utils";
import { getRequestMeta } from "@/lib/security/audit";
import { updateAffairSchema } from "@/lib/validations/affairs";
import { computeSeverity, isInherentlyMandateCategory } from "@/config/labels";
import {
  assertPublishable,
  PublishGuardError,
  VERIFIED_BY_MODERATION,
  PUBLISHED_STATUS,
} from "@/services/affairs/publish-guard";

class PartyAtTimeConflictError extends Error {}

function partyAtTimeConflict() {
  return NextResponse.json(
    {
      // `error` is the field the form displays: it carries the recovery step.
      error:
        "Le parti au moment des faits a été modifié depuis l’ouverture du formulaire. Rechargez la page avant de l’enregistrer.",
      code: "PARTY_AT_TIME_CONFLICT",
    },
    { status: 409 }
  );
}

export const GET = withAdminAuth(async (_request: NextRequest, context) => {
  const { id } = await context.params;

  const affair = await db.affair.findUnique({
    where: { id },
    include: {
      politician: { select: { id: true, fullName: true, slug: true } },
      sources: true,
    },
  });

  if (!affair) {
    return NextResponse.json({ error: "Affaire non trouvée" }, { status: 404 });
  }

  return NextResponse.json(affair);
});

export const PUT = withAdminAuth(async (request: NextRequest, context) => {
  const { id } = await context.params;

  const body = await request.json();

  const parsed = updateAffairSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const data = parsed.data;

  // Check affair exists
  const existing = await db.affair.findUnique({
    where: { id },
    include: { sources: true, politician: { select: { slug: true } } },
  });

  if (!existing) {
    return NextResponse.json({ error: "Affaire non trouvée" }, { status: 404 });
  }

  if (existing.publicationStatus === "PUBLISHED" && data.politicianId !== existing.politicianId) {
    return NextResponse.json(
      {
        error: "Réattribution interdite depuis le formulaire générique",
        code: "PUBLISHED_AFFAIR_POLITICIAN_CHANGE_REQUIRES_DEDICATED_WORKFLOW",
        message: "La réattribution d’une affaire publiée est une opération éditoriale dédiée.",
      },
      { status: 409 }
    );
  }

  const selectedPolitician = await db.politician.findUnique({
    where: { id: data.politicianId },
    select: { slug: true },
  });
  if (!selectedPolitician) {
    return NextResponse.json(
      { error: "Personnalité politique introuvable", code: "POLITICIAN_NOT_FOUND" },
      { status: 404 }
    );
  }

  // Party at the time of the facts (#1626): absent keeps the stored value. A change,
  // removal included, must carry the sourced justification written to the audit log.
  const partyAtTimeChanged =
    data.partyAtTimeId !== undefined && data.partyAtTimeId !== existing.partyAtTimeId;
  // The form sends the value it loaded: a correction saved since then by someone else is a
  // conflict, not something to overwrite silently.
  if (
    data.partyAtTimeId !== undefined &&
    data.partyAtTimeExpectedId !== undefined &&
    data.partyAtTimeExpectedId !== existing.partyAtTimeId
  ) {
    return partyAtTimeConflict();
  }
  if (partyAtTimeChanged && !data.partyAtTimeJustification) {
    return NextResponse.json(
      {
        error:
          "Justification requise : indiquez la source qui établit le parti au moment des faits.",
        code: "PARTY_AT_TIME_JUSTIFICATION_REQUIRED",
      },
      { status: 400 }
    );
  }
  const partyRef = { select: { id: true, name: true, shortName: true } } as const;
  const [previousParty, nextParty] = partyAtTimeChanged
    ? await Promise.all([
        existing.partyAtTimeId
          ? db.party.findUnique({ where: { id: existing.partyAtTimeId }, ...partyRef })
          : null,
        data.partyAtTimeId
          ? db.party.findUnique({ where: { id: data.partyAtTimeId }, ...partyRef })
          : null,
      ])
    : [null, null];
  if (partyAtTimeChanged && data.partyAtTimeId && !nextParty) {
    return NextResponse.json(
      { error: "Parti introuvable", code: "PARTY_NOT_FOUND" },
      { status: 404 }
    );
  }

  // The slug is the affair's long-term URL: a title edit leaves it alone unless the editor opts in
  // with `regenerateSlug`. A politician change still rebuilds it, because the slug starts with the
  // politician's slug and would otherwise name the wrong person. That change is refused above on a
  // published affair, so it only ever moves a URL that is not public yet.
  const politicianChanged = existing.politicianId !== data.politicianId;
  let newSlug: string | undefined;
  let oldSlugToSave: string | undefined;
  if (politicianChanged || data.regenerateSlug) {
    const politicianSlug = politicianChanged ? selectedPolitician.slug : existing.politician.slug;

    const baseSlug = generateAffairSlug(politicianSlug, data.title);
    newSlug = baseSlug;
    let counter = 1;
    while (
      await db.affair.findFirst({
        where: { slug: newSlug, id: { not: id } },
      })
    ) {
      newSlug = `${baseSlug}-${counter}`;
      counter++;
    }
    // Kept in `oldSlugs` so the previous URL redirects to the new one.
    if (newSlug !== existing.slug) {
      oldSlugToSave = existing.slug;
    }
  }

  // Recompute severity on update
  const mandateRelated = data.isRelatedToMandate ?? isInherentlyMandateCategory(data.category);
  const severity = computeSeverity(data.category, mandateRelated);

  // Update affair, and its monitoring in the same transaction
  let affair;
  try {
    affair = await db.$transaction(async (tx) => {
      if (partyAtTimeChanged) {
        // Written only if the stored value is still the one read above, so the audit's "from"
        // cannot be stale: a concurrent correction makes this update match no row.
        const guarded = await tx.affair.updateMany({
          where: { id, partyAtTimeId: existing.partyAtTimeId },
          data: { partyAtTimeId: data.partyAtTimeId ?? null },
        });
        if (guarded.count === 0) throw new PartyAtTimeConflictError();
      }
      const updated = await tx.affair.update({
        where: { id },
        data: {
          politicianId: data.politicianId,
          title: data.title,
          ...(newSlug && { slug: newSlug }),
          ...(oldSlugToSave && { oldSlugs: { push: oldSlugToSave } }),
          description: data.description,
          status: data.status,
          category: data.category,
          // Le PUT remplace la fiche : omettre le champ le laisserait à sa valeur
          // précédente sans que le formulaire ait pu le changer. Défaut explicite.
          jurisdictionOrder: data.jurisdictionOrder ?? "PENAL",
          severity,
          isRelatedToMandate: mandateRelated,
          involvement: data.involvement || "DIRECT",
          subjectLabel: data.subjectLabel?.trim() || null,
          subjectKind: data.subjectKind || null,
          subjectNote: data.subjectNote?.trim() || null,
          involvementNote: data.involvementNote?.trim() || null,
          // RGPD art. 10 : la transition vers PUBLISHED passe exclusivement par
          // le guard (après application des champs et des sources). Les autres
          // statuts (dépublication) restent des écritures directes.
          ...(data.publicationStatus &&
            data.publicationStatus !== PUBLISHED_STATUS && {
              publicationStatus: data.publicationStatus,
            }),
          factsDate: data.factsDate ? new Date(data.factsDate) : null,
          startDate: data.startDate ? new Date(data.startDate) : null,
          verdictDate: data.verdictDate ? new Date(data.verdictDate) : null,
          sentence: data.sentence || null,
          appeal: data.appeal || false,
          // Detailed sentence
          prisonMonths: data.prisonMonths ?? null,
          prisonFirmMonths: data.prisonFirmMonths ?? null,
          fineAmount: data.fineAmount ?? null,
          ineligibilityMonths: data.ineligibilityMonths ?? null,
          ineligibilityFirmMonths: data.ineligibilityFirmMonths ?? null,
          communityService: data.communityService ?? null,
          otherSentence: data.otherSentence || null,
          // Jurisdiction
          court: data.court || null,
          caseNumber: data.caseNumber || null,
        },
      });
      if (partyAtTimeChanged) {
        const meta = getRequestMeta(request);
        await tx.auditLog.create({
          data: {
            action: "UPDATE",
            entityType: "Affair",
            entityId: id!,
            changes: {
              field: "partyAtTimeId",
              from: previousParty,
              to: nextParty,
              justification: data.partyAtTimeJustification!,
            },
            ipAddress: meta.ip,
            userAgent: meta.userAgent,
          },
        });
      }
      await reconcileAffairMonitoring(tx, id!);
      return updated;
    });
  } catch (err) {
    if (err instanceof PartyAtTimeConflictError) return partyAtTimeConflict();
    throw err;
  }

  // Handle sources: delete old ones and create new ones
  // (simpler than diffing for MVP)
  await db.source.deleteMany({ where: { affairId: id } });

  await db.source.createMany({
    data: data.sources.map((s) => ({
      affairId: id!,
      url: s.url,
      title: s.title,
      publisher: s.publisher,
      publishedAt: new Date(s.publishedAt),
      excerpt: s.excerpt || null,
      sourceType: s.sourceType || "MANUAL",
    }))!,
  });

  // Transition vers PUBLISHED : via le guard, qui re-vérifie sources et
  // rattachements puis écrit verifiedAt/verifiedBy atomiquement.
  const wantsPublish =
    data.publicationStatus === PUBLISHED_STATUS && existing.publicationStatus !== PUBLISHED_STATUS;
  if (wantsPublish) {
    try {
      await assertPublishable(id!, { verifiedBy: VERIFIED_BY_MODERATION });
    } catch (err) {
      if (err instanceof PublishGuardError) {
        return NextResponse.json(
          {
            error: "Affaire non publiable",
            reasons: err.reasons.map((r) => r.message),
            fieldsSaved: true,
          },
          { status: 422 }
        );
      }
      throw err;
    }
  }

  // Le formulaire complet tranche aussi le statut : sans cette clôture, la file
  // de modération continuerait de compter un travail déjà fait, par le chemin
  // d'édition le plus courant.
  const statusDecided =
    wantsPublish ||
    (data.publicationStatus !== undefined && data.publicationStatus !== existing.publicationStatus);
  if (statusDecided) {
    await closeModerationReviews([id!], VERIFIED_BY_MODERATION);
  }

  // Log action
  await db.auditLog.create({
    data: {
      action: "UPDATE",
      entityType: "Affair",
      entityId: affair.id,
      changes: {
        title: affair.title,
        ...(oldSlugToSave && { slug: { from: oldSlugToSave, to: affair.slug } }),
      },
    },
  });

  // Invalidate cache for affair and related politician
  invalidateEntity("affair");
  const pol = await db.politician.findUnique({
    where: { id: data.politicianId },
    select: { slug: true },
  });
  if (pol) invalidateEntity("politician", pol.slug);
  await refreshProfilesForModeration({ affairIds: [id!] }, "admin:affaire-modifiée");

  return NextResponse.json(affair);
});

export const DELETE = withAdminAuth(async (_request: NextRequest, context) => {
  const { id } = await context.params;

  const affair = await db.affair.findUnique({
    where: { id },
    select: { id: true, title: true, politician: { select: { slug: true } } },
  });

  if (!affair) {
    return NextResponse.json({ error: "Affaire non trouvée" }, { status: 404 });
  }

  // Resolved before the delete: the row and its links disappear with it.
  const profileTargets = await resolveProfileTargets({ affairIds: [id!] });

  // Delete affair (sources will cascade)
  await db.affair.delete({ where: { id } });

  // Log action
  await db.auditLog.create({
    data: {
      action: "DELETE",
      entityType: "Affair",
      entityId: id!,
      changes: { title: affair.title },
    },
  });

  invalidateEntity("affair");
  if (affair.politician?.slug) invalidateEntity("politician", affair.politician.slug);
  await refreshProfilesForModeration({ politicianIds: profileTargets }, "admin:affaire-supprimée");

  return NextResponse.json({ success: true });
});
