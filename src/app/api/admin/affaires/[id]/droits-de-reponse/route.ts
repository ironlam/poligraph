import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/api/with-admin-auth";
import { createAffairReply, updateAffairReply } from "@/lib/affairs/replies";
import { getAffairRepliesTag } from "@/lib/data/affair-replies";
import { getRequestMeta } from "@/lib/security";
import {
  affairReplyDraftSchema,
  affairReplyUpdateSchema,
} from "@/lib/security/schemas/affair-reply";
import { withValidation } from "@/lib/security/validate";

export const POST = withAdminAuth(
  withValidation(affairReplyDraftSchema, async (request, { params }, input) => {
    const { id } = await params;
    if (!id) return NextResponse.json({ error: "Affaire introuvable" }, { status: 404 });
    const replyId = await createAffairReply(id, input, getRequestMeta(request));
    if (!replyId) return NextResponse.json({ error: "Affaire introuvable" }, { status: 404 });
    return NextResponse.json({ replyId }, { status: 201 });
  })
);

export const PATCH = withAdminAuth(
  withValidation(affairReplyUpdateSchema, async (request, { params }, input) => {
    const { id } = await params;
    if (!id) return NextResponse.json({ error: "Affaire introuvable" }, { status: 404 });
    const result = await updateAffairReply(id, input, getRequestMeta(request));
    switch (result.status) {
      case "missing":
        return NextResponse.json({ error: "Réponse introuvable" }, { status: 404 });
      case "conflict":
        return NextResponse.json(
          { error: "La réponse a changé. Rechargez la fiche avant de réessayer." },
          { status: 409 }
        );
      case "private_affair":
        return NextResponse.json(
          { error: "La fiche doit être publique pour y publier une réponse." },
          { status: 409 }
        );
      case "ok":
        if (result.publicChanged) revalidateTag(getAffairRepliesTag(id), { expire: 0 });
        return NextResponse.json({ ok: true });
    }
  })
);
