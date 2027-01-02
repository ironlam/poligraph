import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAdminAuth } from "@/lib/api/with-admin-auth";

export const POST = withAdminAuth(async (_request, context) => {
  const { id } = await context.params;

  const post = await db.socialPost.findUnique({ where: { id } });
  if (!post) {
    return NextResponse.json({ error: "Post non trouvé" }, { status: 404 });
  }
  if (post.status !== "PENDING_REVIEW") {
    return NextResponse.json({ error: `Statut invalide : ${post.status}` }, { status: 400 });
  }

  // Conditional write: a post rejected in the meantime (batch rejection) stays rejected.
  const { count } = await db.socialPost.updateMany({
    where: { id, status: "PENDING_REVIEW" },
    data: { status: "APPROVED" },
  });
  if (count === 0) {
    return NextResponse.json(
      { error: "Ce post n'est plus en attente, rechargez la page" },
      { status: 409 }
    );
  }
  const updated = await db.socialPost.findUnique({ where: { id } });

  return NextResponse.json({ post: updated });
});
