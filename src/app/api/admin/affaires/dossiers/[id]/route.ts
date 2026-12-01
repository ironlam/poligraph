import { NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { withValidation, getRequestMeta } from "@/lib/security";
import {
  updateAffairCaseSchema,
  type UpdateAffairCaseBody,
} from "@/lib/security/schemas/affair-case";
import { getAffairCaseDetail, updateAffairCase } from "@/services/affairs/affair-case";
import { affairCaseErrorResponse } from "../errors";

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
      return NextResponse.json(await updateAffairCase(id, body, getRequestMeta(request)));
    } catch (error) {
      return affairCaseErrorResponse(error);
    }
  })
);
