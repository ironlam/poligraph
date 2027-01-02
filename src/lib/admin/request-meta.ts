import { headers } from "next/headers";
import type { RequestMeta } from "@/lib/security/audit";

/**
 * Audit metadata of the request behind a server action: the counterpart of `getRequestMeta` for
 * API routes, which read the same headers from the request object.
 */
export async function actionRequestMeta(): Promise<RequestMeta> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  return {
    ip: forwarded?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown",
    userAgent: h.get("user-agent") || "unknown",
  };
}
