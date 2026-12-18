"use server";

import { db } from "@/lib/db";
import { invalidateEntity } from "@/lib/cache";
import { refreshProfilesForModeration } from "@/lib/politicians/profile-snapshot/moderation";
import { adminActionArgs } from "@/lib/admin/action";
import { PublicationStatus } from "@/generated/prisma";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canPublishFactCheck } from "@/lib/factchecks/pending-verdict";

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
