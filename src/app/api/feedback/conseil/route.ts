import { NextResponse } from "next/server";
import { CONSEIL_FORMULAIRE_DELAI_MIN_MS } from "@/config/conseil-municipal";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { isMissingTableError } from "@/lib/data/commune-population";
import { isSameOrigin } from "@/lib/security/same-origin";
import { withValidation } from "@/lib/security/validate";
import { conseilSignalementSchema } from "@/lib/territoires/conseil-signalement";
import { creerSignalementConseil } from "@/services/territoires/conseil-signalements";

/**
 * Citizen report of official documents of a session of the municipal council. Under /api/feedback
 * on purpose: the proxy gives it the per-address quota of the feedback form (six an hour, shared).
 * The service adds a global cap and a cap per commune, and writes drafts only.
 */
export const POST = withPublicRoute(async (request, context) => {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Origine refusée" }, { status: 403 });
  }

  return withValidation(conseilSignalementSchema, async (_req, _ctx, body) => {
    // A robot filled the trap field or sent the form at once: answered as a success, nothing kept.
    if (body.website || (body.delaiMs ?? 0) < CONSEIL_FORMULAIRE_DELAI_MIN_MS) {
      return NextResponse.json({ success: true, crees: 0 });
    }

    let result;
    try {
      result = await creerSignalementConseil(body);
    } catch (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          { error: "Le formulaire est momentanément indisponible." },
          { status: 503 }
        );
      }
      throw error;
    }

    switch (result.statut) {
      case "RECU":
        return NextResponse.json({ success: true, crees: result.crees, connus: result.connus });
      case "AUCUN_DOCUMENT":
        return NextResponse.json(
          { error: "Indiquez au moins un lien vers un document de la séance." },
          { status: 400 }
        );
      case "DATE_TROP_ANCIENNE":
        return NextResponse.json(
          { error: "Cette séance est trop ancienne pour cette page." },
          { status: 400 }
        );
      case "DATE_FUTURE":
        return NextResponse.json(
          {
            error:
              "Seul un ordre du jour peut annoncer une séance à venir. Vérifiez la date de la séance.",
          },
          { status: 400 }
        );
      case "COMMUNE_HORS_ESSAI":
        return NextResponse.json(
          { error: "Cette commune n'est pas encore couverte par cette page." },
          { status: 400 }
        );
      case "FILE_COMMUNE_PLEINE":
        return NextResponse.json(
          {
            error:
              "Plusieurs documents de cette commune attendent déjà d'être relus. Réessayez dans quelques jours.",
          },
          { status: 503 }
        );
      case "PLAFOND":
        // Fixed message, no data from the request: the signal of a mass sending.
        console.warn("[conseil] plafond global atteint, signalement refusé");
        return NextResponse.json(
          {
            error:
              "Le formulaire reçoit trop de signalements en ce moment. Réessayez dans une heure.",
          },
          { status: 503, headers: { "Retry-After": "3600" } }
        );
    }
  })(request, context);
});
