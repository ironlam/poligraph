"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import { bulkIdsSchema, bulkInvalid, pluralize, type BulkActionResult } from "@/lib/admin/bulk";
import { markReviewedNoChangeBatch } from "@/services/affairs/monitoring/batch";

// Same actor as the single « Rien de neuf » route: the admin has one shared account.
const ACTOR_ID = "admin";

export const markNoChangeBatchAction = adminAction(
  z.strictObject({ ids: bulkIdsSchema }),
  async ({ ids }): Promise<BulkActionResult> => {
    const { done, skipped } = await markReviewedNoChangeBatch(ids, ACTOR_ID);
    revalidatePath("/admin/affaires/echeances");
    const parts = [
      done > 0
        ? pluralize(
            done,
            "suivi enregistré « Rien de neuf »",
            "suivis enregistrés « Rien de neuf »"
          )
        : "Aucun suivi enregistré",
    ];
    if (skipped.length > 0) {
      parts.push(
        `${pluralize(skipped.length, "affaire a changé", "affaires ont changé")} depuis l'affichage, à revoir une par une : ${skipped.map((s) => s.title).join(" ; ")}`
      );
    }
    return { ok: done > 0 || skipped.length === 0, message: parts.join(". ") };
  },
  { onInvalid: bulkInvalid }
);
