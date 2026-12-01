import { NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { withValidation, getRequestMeta } from "@/lib/security";
import {
  updateAffairCaseSchema,
  type UpdateAffairCaseBody,
} from "@/lib/security/schemas/affair-case";
import { getAffairCaseDetail, updateAffairCase } from "@/services/affairs/affair-case";
import { affairCaseErrorResponse } from "../errors";
import { invalidateAffairCasePages } from "../invalidate";

type Context = { params: Promise<{ id: string }> };

export const GET = withAdminAuth(async (_request, context) => {
  const { id } = await (context as Context).params;
  const detail = await getAffairCaseDetail(id);
  if (!detail) return NextResponse.json({ error: "Dossier introuvable" }, { status: 404 });
  return NextResponse.json(detail);
});

/** Title and summary only. The slug stays: it will carry the public URL (lot 3). */
export const PATCH = withAdminAuth(
  withValidation(updateAffairCaseSchema, async (request, context, body: UpdateAffairCaseBody) => {
    const { id } = await (context as Context).params;
    try {
      const result = await updateAffairCase(id, body, getRequestMeta(request));
      // The title shows on every member page.
      if (result.changed) await invalidateAffairCasePages(id);
      return NextResponse.json(result);
    } catch (error) {
      return affairCaseErrorResponse(error);
    }
  })
);
