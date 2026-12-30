"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { adminActionArgs } from "@/lib/admin/action";
import { db } from "@/lib/db";
import { invalidateAffectedPoliticians, invalidateEntity } from "@/lib/cache";
import { PublicationStatus } from "@/generated/prisma";
import { loadBlockingDecisions, type BlockingDecision } from "@/lib/data/blocking-decisions";
import {
  assertPublishable,
  PublishGuardError,
  PUBLISHED_STATUS,
  VERIFIED_BY_MODERATION,
} from "@/services/affairs/publish-guard";
import { resolveProfileTargets } from "@/lib/politicians/profile-snapshot/request";
import { refreshProfilesForModeration } from "@/lib/politicians/profile-snapshot/moderation";

type PublicationStatusResult =
  | { ok: true }
  | { ok: false; error: string; blocking?: BlockingDecision[] };

const affairId = z.string().min(1);

/**
 * Changes the publication status from the affair detail page. A refusal is RETURNED, not thrown:
 * in production Next hides the message of an error thrown by a server action, and the moderator
 * would land on the generic error boundary instead of reading the reason.
 */
export const updateAffairPublicationStatus = adminActionArgs(
  z.tuple([affairId, z.enum(PublicationStatus)]),
  async (id, status): Promise<PublicationStatusResult> => {
    // Needed to invalidate the public surfaces: the affair page is keyed by slug
    // and the politician profile embeds the affair list.
    const target = await db.affair.findUnique({
      where: { id },
      select: { slug: true, politician: { select: { slug: true } } },
    });
    if (!target) {
      return { ok: false, error: "Affaire introuvable" };
    }

    if (status === PUBLISHED_STATUS) {
      // RGPD art. 10 : publication uniquement via le guard (sources +
      // rattachements validés, verifiedAt/verifiedBy écrits atomiquement).
      try {
        await assertPublishable(id, { verifiedBy: VERIFIED_BY_MODERATION });
      } catch (err) {
        if (err instanceof PublishGuardError) {
          // The reasons carry the blocking decision ids. Flattening them to a sentence used
          // to strand the moderator: told that a decision blocked them, with no way to
          // reach it. They travel to the client so the block is resolvable in place.
          // Toute raison qui porte des identifiants, pas seulement celle qui existait
          // quand ce code a été écrit : la garde en a gagné une seconde
          // (ASSISTED_MATCHING_DECISION), et filtrer sur un code nommé aurait rendu le
          // panneau vide pour une affaire bloquée uniquement par une confirmation assistée.
          const decisionIds = err.reasons.flatMap((r) => ("decisionIds" in r ? r.decisionIds : []));
          return {
            ok: false,
            error: `Affaire non publiable : ${err.reasons.map((r) => r.message).join(" ; ")}`,
            blocking: await loadBlockingDecisions(decisionIds),
          };
        }
        throw err;
      }
      await db.auditLog.create({
        data: {
          action: "UPDATE",
          entityType: "Affair",
          entityId: id,
          changes: { publicationStatus: status },
        },
      });
    } else {
      // Depublication: the row and its audit trail commit together, and nothing
      // is invalidated until the commit succeeds (#572).
      await db.$transaction([
        db.affair.update({ where: { id }, data: { publicationStatus: status } }),
        db.auditLog.create({
          data: {
            action: "UPDATE",
            entityType: "Affair",
            entityId: id,
            changes: { publicationStatus: status },
          },
        }),
      ]);
    }

    // Only past the commit. Purging "affairs" also regenerates the sitemap shards
    // that announce this URL (#572).
    invalidateEntity("affair", target.slug);
    invalidateAffectedPoliticians([target.politician?.slug]);
    await refreshProfilesForModeration({ affairIds: [id] }, "admin:affaire-statut");
    revalidatePath(`/admin/affaires/${id}`);
    return { ok: true };
  },
  { onInvalid: (): PublicationStatusResult => ({ ok: false, error: "Requête invalide" }) }
);

// Bound to the affair id by the delete forms: the form data arrives after it and is not read.
const deleteArgs = z.tuple([affairId], z.unknown());

/** Delete button of the detail page. */
export const deleteAffairFromDetail = adminActionArgs(deleteArgs, async (id) => {
  // Resolved before the delete: the row and its links disappear with it.
  const profileTargets = await resolveProfileTargets({ affairIds: [id] });
  await db.affair.delete({ where: { id } });
  await refreshProfilesForModeration({ politicianIds: profileTargets }, "admin:affaire-supprimée");
  redirect("/admin/affaires");
});

/** Delete button of the edit page: also writes the audit entry and purges the caches. */
export const deleteAffairFromEdit = adminActionArgs(deleteArgs, async (id) => {
  const affair = await db.affair.findUnique({
    where: { id },
    select: { title: true, politician: { select: { slug: true } } },
  });

  // Resolved before the delete: the row and its links disappear with it.
  const profileTargets = await resolveProfileTargets({ affairIds: [id] });
  await db.affair.delete({ where: { id } });

  await db.auditLog.create({
    data: {
      action: "DELETE",
      entityType: "Affair",
      entityId: id,
      changes: { title: affair?.title },
    },
  });

  invalidateEntity("affair");
  if (affair?.politician?.slug) invalidateEntity("politician", affair.politician.slug);
  await refreshProfilesForModeration({ politicianIds: profileTargets }, "admin:affaire-supprimée");

  redirect("/admin/affaires");
});
