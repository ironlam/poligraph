import { NextRequest, NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { getRequestMeta } from "@/lib/security";
import { MAX_TEAM_PHOTO_BYTES, teamPhotoFieldsSchema } from "@/lib/photos/team-photo";
import { setTeamPhoto } from "@/services/politicians/team-photo";

/**
 * Upload of a portrait sent by a candidate's team (multipart form: `file`, `photographer`,
 * `agreementDate`, `agreementReference`). A route rather than a server action because it carries
 * a file. `withValidation` reads JSON only, so the text fields go through the same zod schema
 * here, with `safeParse`.
 */
export const POST = withAdminAuth(async (request: NextRequest, context) => {
  const { id } = await context.params;
  if (!id) return NextResponse.json({ error: "Identifiant manquant" }, { status: 400 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Formulaire illisible" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof Blob) || file.size === 0) {
    return NextResponse.json({ error: "Aucun fichier reçu" }, { status: 400 });
  }
  if (file.size > MAX_TEAM_PHOTO_BYTES) {
    return NextResponse.json({ error: "Fichier trop lourd (4 Mo au maximum)" }, { status: 400 });
  }

  const parsed = teamPhotoFieldsSchema.safeParse({
    photographer: form.get("photographer"),
    agreementDate: form.get("agreementDate"),
    agreementReference: form.get("agreementReference"),
  });
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Champs invalides",
        issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })),
      },
      { status: 400 }
    );
  }

  const result = await setTeamPhoto({
    politicianId: id,
    buffer: Buffer.from(await file.arrayBuffer()),
    fields: parsed.data,
    meta: getRequestMeta(request),
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ photoUrl: result.photoUrl });
});
