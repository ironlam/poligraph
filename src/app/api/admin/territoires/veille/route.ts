import { NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { getRequestMeta } from "@/lib/security/audit";
import { withValidation } from "@/lib/security/validate";
import { creerBrouillonVeille, veilleBrouillonSchema } from "@/lib/territoires/veille";

const REFUS: Record<string, { status: number; error: string }> = {
  DEJA_CONNU: { status: 409, error: "Ce fait est déjà enregistré pour ce territoire." },
  TERRITOIRE_INCONNU: { status: 400, error: "Ce territoire n'existe pas." },
  SOURCE_REFUSEE: {
    status: 400,
    error: "Cette adresse n'est pas une source admise pour ce territoire.",
  },
};

/**
 * POST /api/admin/territoires/veille: a person records an event read on a site the routine cannot
 * open. Same body and same checks as the routine's route; the event is a DRAFT like any other and
 * is published from the review queue.
 */
export const POST = withAdminAuth(
  withValidation(veilleBrouillonSchema, async (request, _context, body) => {
    const resultat = await creerBrouillonVeille(body, getRequestMeta(request), "saisie");
    if (resultat.statut === "CREE") {
      return NextResponse.json({ id: resultat.id, status: "DRAFT" }, { status: 201 });
    }
    const refus = REFUS[resultat.statut] ?? { status: 500, error: "Création impossible." };
    return NextResponse.json({ error: refus.error }, { status: refus.status });
  })
);
