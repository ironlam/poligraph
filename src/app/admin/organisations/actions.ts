"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { adminAction } from "@/lib/admin/action";
import {
  acceptOrganizationAlias,
  rejectOrganizationAlias,
  type ReviewAuditContext,
  type ReviewOutcome,
} from "@/services/interests/organization-review";

async function auditContext(): Promise<ReviewAuditContext> {
  const h = await headers();
  return {
    ipAddress: h.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
    userAgent: h.get("user-agent"),
    userId: "admin",
  };
}

const invalid = { onInvalid: (): ReviewOutcome => ({ ok: false, message: "Saisie invalide." }) };

const acceptSchema = z.union([
  z
    .object({ aliasId: z.string().min(1), organizationPublicId: z.string().regex(/^OR-\d{6,}$/) })
    .strict(),
  z
    .object({
      aliasId: z.string().min(1),
      newOrganization: z
        .object({
          name: z.string().trim().min(2).max(200),
          siren: z
            .string()
            .trim()
            .regex(/^\d{9}$/)
            .nullable(),
        })
        .strict(),
    })
    .strict(),
]);

export const acceptAlias = adminAction(
  acceptSchema,
  async (input) => {
    const outcome = await acceptOrganizationAlias(input, await auditContext());
    revalidatePath("/admin/organisations");
    return outcome;
  },
  invalid
);

export const rejectAlias = adminAction(
  z.object({ aliasId: z.string().min(1) }).strict(),
  async ({ aliasId }) => {
    const outcome = await rejectOrganizationAlias(aliasId, await auditContext());
    revalidatePath("/admin/organisations");
    return outcome;
  },
  invalid
);
