import { NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { withValidation, getRequestMeta } from "@/lib/security";
import { correctMandateSchema } from "@/lib/security/schemas/mandate";
import { correctMandate } from "@/lib/mandates/correct";
import { invalidateEntity } from "@/lib/cache";
import { refreshProfilesForModeration } from "@/lib/politicians/profile-snapshot/moderation";

export const POST = withAdminAuth(
  withValidation(correctMandateSchema, async (request, context, body) => {
    const { id } = await context.params;
    const result = await correctMandate(id!, body, getRequestMeta(request));
    if (result.kind === "not-found") {
      return NextResponse.json({ error: "Mandat non trouvé sur cette fiche." }, { status: 404 });
    }
    if (result.kind !== "saved") {
      const messages = {
        conflict:
          "Ce mandat a changé depuis l'ouverture du formulaire. Rechargez la fiche avant de corriger.",
        "dedicated-editor":
          "Cette fonction se corrige dans son outil dédié (gouvernement ou direction de parti).",
        "already-current": "Un autre mandat de ce type est déjà en cours sur cette fiche.",
      };
      return NextResponse.json({ error: messages[result.kind] }, { status: 409 });
    }
    await refreshProfilesForModeration(
      { politicianIds: [result.politicianId] },
      "admin:mandat-corrigé"
    );
    invalidateEntity("mandate");
    invalidateEntity("politician", result.slug);
    // Mayor listings, municipal pages, party seats and parliamentary groups read mandates under
    // their own tags, which the two calls above leave alone.
    invalidateEntity("election");
    invalidateEntity("election-2026");
    invalidateEntity("party");
    invalidateEntity("vote");
    return NextResponse.json({ success: true });
  })
);
