import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { withValidation } from "@/lib/security/validate";
import { getRequestMeta } from "@/lib/security/audit";
import { financialContextSchema } from "@/lib/factchecks/financial-context";
import {
  FinancialContextError,
  reviewFinancialContext,
} from "@/lib/factchecks/review-financial-context";

export const POST = withAdminAuth(
  withValidation(financialContextSchema, async (request, context, body) => {
    const { id } = await context.params;
    if (!id) return NextResponse.json({ error: "Identifiant manquant" }, { status: 400 });
    try {
      const result = await reviewFinancialContext(id, body, getRequestMeta(request));
      // Withdrawal must expire this page immediately, without purging every fact-check.
      if (result.slug) {
        revalidateTag(`factcheck:${result.slug}`, { expire: 0 });
        revalidatePath(`/factchecks/${result.slug}`);
      }
      revalidatePath(`/admin/factchecks/${id}/hatvp`);
      return NextResponse.json({ success: true, reviewedAt: result.reviewedAt });
    } catch (error) {
      if (error instanceof FinancialContextError)
        return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
    }
  })
);
