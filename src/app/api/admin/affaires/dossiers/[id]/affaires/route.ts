import { NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { withValidation, getRequestMeta } from "@/lib/security";
import {
  affairCaseMembershipSchema,
  type AffairCaseMembershipBody,
} from "@/lib/security/schemas/affair-case";
import { addAffairToCase, removeAffairFromCase } from "@/services/affairs/affair-case";
import { affairCaseErrorResponse } from "../../errors";
import { invalidateAffairCasePages } from "../../invalidate";

/**
 * Adds an affair to the case, or removes it. Neither touches the fiche's own fields, but both
 * change the « Dans le même dossier » section of every member page.
 */
export const POST = withAdminAuth(
  withValidation(
    affairCaseMembershipSchema,
    async (request, context, body: AffairCaseMembershipBody) => {
      const { id } = await (context as { params: Promise<{ id: string }> }).params;
      const meta = getRequestMeta(request);
      try {
        const result =
          body.operation === "ADD"
            ? await addAffairToCase(id, body.affairId, meta)
            : await removeAffairFromCase(id, body.affairId, meta);
        // The fiche that left is no longer a member: named explicitly.
        await invalidateAffairCasePages(id, [body.affairId]);
        return NextResponse.json(result);
      } catch (error) {
        return affairCaseErrorResponse(error);
      }
    }
  )
);
