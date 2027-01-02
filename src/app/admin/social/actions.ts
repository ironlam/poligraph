"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import { bulkIdsSchema, bulkInvalid, pluralize, type BulkActionResult } from "@/lib/admin/bulk";
import { actionRequestMeta } from "@/lib/admin/request-meta";
import {
  rejectSocialPostsBulk,
  rejectStaleSocialPosts,
  STALE_SOCIAL_POST_CAP,
  type SocialBulkResult,
} from "@/services/social/bulk-reject";

function describe(result: SocialBulkResult): BulkActionResult {
  if (!result.ok) {
    const messages = {
      TOO_MANY: `Plus de ${STALE_SOCIAL_POST_CAP} posts visés : rien n'a été rejeté.`,
      CHANGED: "Des posts ont changé pendant l'opération : rien n'a été rejeté, rechargez la page.",
      CUTOFF_TOO_RECENT: "Date limite invalide : rechargez la page.",
    } as const;
    return { ok: false, message: messages[result.reason] };
  }
  const skipped =
    result.skipped > 0
      ? ` ${pluralize(result.skipped, "post n'était plus en attente", "posts n'étaient plus en attente")}.`
      : "";
  return {
    ok: true,
    message:
      result.rejected === 0
        ? `Aucun post rejeté.${skipped}`
        : `${pluralize(result.rejected, "post rejeté", "posts rejetés")}.${skipped}`,
  };
}

export const rejectSocialPostsBulkAction = adminAction(
  z.strictObject({ ids: bulkIdsSchema }),
  async ({ ids }): Promise<BulkActionResult> => {
    const result = await rejectSocialPostsBulk(ids, await actionRequestMeta());
    revalidatePath("/admin/social");
    return describe(result);
  },
  { onInvalid: bulkInvalid }
);

export const rejectStaleSocialPostsAction = adminAction(
  z.strictObject({ cutoff: z.iso.datetime({ message: "Date limite invalide" }) }),
  async ({ cutoff }): Promise<BulkActionResult> => {
    const result = await rejectStaleSocialPosts(new Date(cutoff), await actionRequestMeta());
    revalidatePath("/admin/social");
    return describe(result);
  },
  { onInvalid: bulkInvalid }
);
