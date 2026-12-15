import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withValidation } from "@/lib/security/validate";
import { feedbackSchema } from "@/lib/security/schemas/feedback";
import { isMissingTableError } from "@/lib/data/commune-population";
import { FEEDBACK_GLOBAL_CAP, FEEDBACK_GLOBAL_WINDOW_MS } from "@/config/feedback";

/** Un navigateur envoie toujours Origin sur un POST : une origine différente n'est pas notre formulaire. */
function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

export const POST = withPublicRoute(async (request, context) => {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Origine refusée" }, { status: 403 });
  }

  return withValidation(feedbackSchema, async (_req, _ctx, body) => {
    // Un robot a rempli le champ piège : on répond comme si de rien n'était, sans rien enregistrer.
    if (body.website) return NextResponse.json({ success: true });

    try {
      // Compté en base plutôt que dans Redis : seuls les retours réellement enregistrés pèsent,
      // et le plafond tient même si la limitation de débit du proxy est indisponible.
      const recent = await db.visitorFeedback.count({
        where: { createdAt: { gte: new Date(Date.now() - FEEDBACK_GLOBAL_WINDOW_MS) } },
      });
      if (recent >= FEEDBACK_GLOBAL_CAP) {
        // Message fixe, sans donnée de la requête : c'est le signal d'un envoi en masse.
        console.warn("[feedback] plafond global atteint, envoi refusé");
        return NextResponse.json(
          {
            error: "Le formulaire reçoit trop de messages en ce moment. Réessayez dans une heure.",
          },
          {
            status: 503,
            headers: { "Retry-After": String(Math.ceil(FEEDBACK_GLOBAL_WINDOW_MS / 1000)) },
          }
        );
      }

      await db.visitorFeedback.create({
        data: {
          category: body.category,
          message: body.message,
          pagePath: body.pagePath,
          contactEmail: body.contactEmail,
        },
      });
    } catch (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          { error: "Le formulaire est momentanément indisponible." },
          { status: 503 }
        );
      }
      throw error;
    }

    return NextResponse.json({ success: true });
  })(request, context);
});
