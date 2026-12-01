import { NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { withValidation, getRequestMeta } from "@/lib/security";
import { groupAffairsSchema, type GroupAffairsBody } from "@/lib/security/schemas/affair-case";
import { groupAffairsInCase } from "@/services/affairs/affair-case";
import { affairCaseErrorResponse } from "../errors";
import { invalidateAffairCasePages } from "../invalidate";

/**
 * Puts several affairs in one case: from the duplicate queue (a pair ruled « même
 * dossier ») and from the press workbench (#1479).
 */
export const POST = withAdminAuth(
  withValidation(groupAffairsSchema, async (request, _context, body: GroupAffairsBody) => {
    try {
      const result = await groupAffairsInCase(body, getRequestMeta(request));
      await invalidateAffairCasePages(result.caseId);
      return NextResponse.json(result);
    } catch (error) {
      return affairCaseErrorResponse(error);
    }
  })
);
