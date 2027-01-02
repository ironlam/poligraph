"use server";

import { db } from "@/lib/db";
import { invalidateEntity } from "@/lib/cache";
import { refreshProfilesForModeration } from "@/lib/politicians/profile-snapshot/moderation";
import { adminActionArgs } from "@/lib/admin/action";
import { PublicationStatus } from "@/generated/prisma";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canPublishFactCheck } from "@/lib/factchecks/pending-verdict";
import { bulkIdsSchema, bulkInvalid, pluralize, type BulkActionResult } from "@/lib/admin/bulk";
import { adminAction } from "@/lib/admin/action";
import { actionRequestMeta } from "@/lib/admin/request-meta";
import { setFactCheckStatusBulk } from "@/services/factchecks/bulk-status";

const updateFactcheckStatusArgs = z.tuple([z.string(), z.enum(PublicationStatus)]);

export const updateFactcheckStatus = adminActionArgs(
  updateFactcheckStatusArgs,
  async (id, status) => {
    const factCheck = await db.factCheck.findUnique({
      where: { id },
      select: { publicationStatus: true, verdict: true },
    });

    // Read from a feed and still without the newsroom's verdict: it cannot be made public.
    if (factCheck && !canPublishFactCheck(factCheck, status)) {
      throw new Error("Verdict de la rédaction à saisir avant publication");
    }

    await db.factCheck.update({
      where: { id },
      data: { publicationStatus: status },
    });

    await db.auditLog.create({
      data: {
        action: "UPDATE",
        entityType: "FactCheck",
        entityId: id,
        changes: { publicationStatus: { from: factCheck?.publicationStatus, to: status } },
      },
    });

    invalidateEntity("factcheck");
    await refreshProfilesForModeration({ factCheckId: id }, "admin:fact-check-statut");
    revalidatePath("/admin/factchecks");
  }
);

const bulkStatusSchema = z.strictObject({
  ids: bulkIdsSchema,
  status: z.enum(["PUBLISHED", "REJECTED"]),
});

export const setFactcheckStatusBulk = adminAction(
  bulkStatusSchema,
  async ({ ids, status }): Promise<BulkActionResult> => {
    const result = await setFactCheckStatusBulk(ids, status, await actionRequestMeta());
    if (!result.ok) {
      if (result.reason === "MISSING") {
        return {
          ok: false,
          message: `${pluralize(result.count, "fact-check a été supprimé", "fact-checks ont été supprimés")} entre-temps : rechargez la page.`,
        };
      }
      if (result.reason === "NOT_DRAFT") {
        return {
          ok: false,
          message: `Rien n'a changé. Seuls les brouillons se traitent par lot, changez les autres un par un : ${result.titles.join(" ; ")}`,
        };
      }
      return {
        ok: false,
        message: `Rien n'a été publié. Verdict de la rédaction à saisir d'abord : ${result.titles.join(" ; ")}`,
      };
    }
    revalidatePath("/admin/factchecks");
    if (result.changed === 0) {
      return { ok: true, message: "Aucun changement : ces fact-checks avaient déjà ce statut." };
    }
    return {
      ok: true,
      message:
        status === "PUBLISHED"
          ? pluralize(result.changed, "fact-check publié", "fact-checks publiés")
          : pluralize(result.changed, "fact-check rejeté", "fact-checks rejetés"),
    };
  },
  { onInvalid: bulkInvalid }
);
