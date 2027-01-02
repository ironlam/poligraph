"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import { bulkIdsSchema, bulkInvalid, pluralize, type BulkActionResult } from "@/lib/admin/bulk";
import { actionRequestMeta } from "@/lib/admin/request-meta";
import { markReviewedNoChangeBatch } from "@/services/affairs/monitoring/batch";

// Same actor as the single « Rien de neuf » route: the admin has one shared account.
const ACTOR_ID = "admin";

/** A long list of titles would fill the screen: the first ones, then a count. */
const TITLES_SHOWN = 5;

function listTitles(titles: string[]): string {
  const shown = titles.slice(0, TITLES_SHOWN).join(" ; ");
  const rest = titles.length - TITLES_SHOWN;
  return rest > 0 ? `${shown} et ${pluralize(rest, "autre", "autres")}` : shown;
}

export const markNoChangeBatchAction = adminAction(
  z.strictObject({ ids: bulkIdsSchema }),
  async ({ ids }): Promise<BulkActionResult> => {
    const { done, changed, failed } = await markReviewedNoChangeBatch(
      ids,
      ACTOR_ID,
      await actionRequestMeta()
    );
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
    if (changed.length > 0) {
      parts.push(
        `${pluralize(changed.length, "affaire a changé", "affaires ont changé")} depuis l'affichage, à revoir une par une : ${listTitles(changed)}`
      );
    }
    if (failed.length > 0) {
      parts.push(
        `${pluralize(failed.length, "affaire n'a pas pu être traitée", "affaires n'ont pas pu être traitées")} : ${listTitles(failed)}`
      );
    }
    // The batch ran: skipped rows are information, and the screen reloads to show what is left.
    return { ok: true, message: `${parts.join(". ")}.` };
  },
  { onInvalid: bulkInvalid }
);
