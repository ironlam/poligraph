import { env } from "@/config/env/server";
import { NextResponse } from "next/server";
import { withMachineAuth } from "@/lib/api/with-machine-auth";
import { getRequestMeta } from "@/lib/security/audit";
import { withValidation } from "@/lib/security/validate";
import { creerBrouillonVeille, veilleBrouillonSchema } from "@/lib/territoires/veille";

const REFUS = {
  COUPEE: { status: 503, error: "Écriture de veille coupée" },
  TERRITOIRE_INCONNU: { status: 422, error: "Territoire inconnu" },
  SOURCE_REFUSEE: { status: 422, error: "Hôte de la source hors registre" },
  PLAFOND: { status: 429, error: "Plafond du jour atteint pour ce territoire" },
} as const;

/**
 * POST /api/veille/evenements: the only write the territorial watch has (D27). Creates one
 * DRAFT event; publication is a separate, human action in the admin.
 */
export const POST = withMachineAuth(
  () => env.VEILLE_TOKEN,
  withValidation(veilleBrouillonSchema, async (request, _context, body) => {
    const resultat = await creerBrouillonVeille(body, getRequestMeta(request));
    if (resultat.statut === "CREE" || resultat.statut === "DEJA_CONNU") {
      const created = resultat.statut === "CREE";
      return NextResponse.json(
        { id: resultat.id, created, status: "DRAFT" },
        { status: created ? 201 : 200 }
      );
    }
    const { status, error } = REFUS[resultat.statut];
    return NextResponse.json({ error }, { status });
  })
);
