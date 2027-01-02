"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import { bulkIdsSchema, bulkInvalid, pluralize, type BulkActionResult } from "@/lib/admin/bulk";
import { actionRequestMeta } from "@/lib/admin/request-meta";
import { setChangelogStatusBulk } from "@/services/changelog/bulk-status";

const schema = z.strictObject({
  ids: bulkIdsSchema,
  status: z.enum(["DRAFT", "PUBLISHED"]),
});

export const setChangelogStatusBulkAction = adminAction(
  schema,
  async ({ ids, status }): Promise<BulkActionResult> => {
    const result = await setChangelogStatusBulk(ids, status, await actionRequestMeta());
    if (!result.ok) {
      if (result.reason === "MISSING") {
        return {
          ok: false,
          message: `${pluralize(result.count, "entrée a été supprimée", "entrées ont été supprimées")} entre-temps : rechargez la page.`,
        };
      }
      return {
        ok: false,
        message: `Rien n'a été publié. Sans lien vers la source : ${result.titles.join(" ; ")}`,
      };
    }
    revalidatePath("/admin/changelog");
    const verb = status === "PUBLISHED" ? "publiée" : "repassée en brouillon";
    const verbs = status === "PUBLISHED" ? "publiées" : "repassées en brouillon";
    return {
      ok: true,
      message:
        result.changed === 0
          ? "Aucun changement : ces entrées avaient déjà ce statut."
          : pluralize(result.changed, `entrée ${verb}`, `entrées ${verbs}`),
    };
  },
  { onInvalid: bulkInvalid }
);
