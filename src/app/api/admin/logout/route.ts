import { clientEnv } from "@/config/env/client";
import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth";
import { withAdminAuth } from "@/lib/api/with-admin-auth";

export const POST = withAdminAuth(async () => {
  await destroySession();
  return NextResponse.redirect(
    new URL("/admin/login", clientEnv.NEXT_PUBLIC_SITE_URL || "http://localhost:3000")
  );
});
