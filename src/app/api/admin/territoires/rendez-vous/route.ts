import { NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { getRequestMeta } from "@/lib/security/audit";
import { withValidation } from "@/lib/security/validate";
import { creerBrouillonRendezVous, rendezVousSchema } from "@/lib/territoires/rendez-vous";

/**
 * POST /api/admin/territoires/rendez-vous: a person records a public meeting read on the official
 * site of a campaign. It is a DRAFT and is published from the review queue. The route never
 * fetches the address.
 */
export const POST = withAdminAuth(
  withValidation(rendezVousSchema, async (request, _context, body) => {
    const result = await creerBrouillonRendezVous(body, getRequestMeta(request));
    if (!result.ok) {
      return NextResponse.json({ error: result.message }, { status: result.httpStatus });
    }
    return NextResponse.json({ id: result.id, status: "DRAFT" }, { status: 201 });
  })
);
