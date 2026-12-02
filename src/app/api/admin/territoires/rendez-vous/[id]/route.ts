import { NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { getRequestMeta } from "@/lib/security/audit";
import { withValidation } from "@/lib/security/validate";
import { rendezVousRelectureSchema, traiterRendezVous } from "@/lib/territoires/rendez-vous";

export const POST = withAdminAuth(
  withValidation(rendezVousRelectureSchema, async (request, context, body) => {
    const { id } = await context.params;
    const result = await traiterRendezVous(id!, body, getRequestMeta(request));
    if (!result.ok) {
      return NextResponse.json({ error: result.message }, { status: result.httpStatus });
    }
    return NextResponse.json({ id: result.id });
  })
);
