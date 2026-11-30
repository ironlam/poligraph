import { NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { getRequestMeta } from "@/lib/security/audit";
import { veilleRelectureSchema } from "@/lib/security/schemas/veille-relecture";
import { withValidation } from "@/lib/security/validate";
import { traiterBrouillonVeille } from "@/lib/territoires/veille-relecture";

export const POST = withAdminAuth(
  withValidation(veilleRelectureSchema, async (request, context, body) => {
    const { id } = await context.params;
    const result = await traiterBrouillonVeille(id!, body, getRequestMeta(request));
    if (!result.ok) {
      return NextResponse.json({ error: result.message }, { status: result.httpStatus });
    }
    return NextResponse.json({ id: result.id });
  })
);
