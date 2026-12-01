import { NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { withValidation, getRequestMeta } from "@/lib/security";
import {
  createAffairCaseSchema,
  type CreateAffairCaseBody,
} from "@/lib/security/schemas/affair-case";
import { createAffairCase, listAffairCases } from "@/services/affairs/affair-case";
import { affairCaseErrorResponse } from "./errors";
import { invalidateAffairCasePages } from "./invalidate";

/** Dossiers communs (#1479). Public since lot 3: each write refreshes the member pages. */
export const GET = withAdminAuth(async () => {
  return NextResponse.json({ cases: await listAffairCases() });
});

export const POST = withAdminAuth(
  withValidation(createAffairCaseSchema, async (request, _context, body: CreateAffairCaseBody) => {
    try {
      const created = await createAffairCase(body, getRequestMeta(request));
      await invalidateAffairCasePages(created.id);
      return NextResponse.json(created, { status: 201 });
    } catch (error) {
      return affairCaseErrorResponse(error);
    }
  })
);
