import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withValidation } from "@/lib/security/validate";
import { searchLogSchema } from "@/lib/security/schemas/search-log";
import { isMissingTableError } from "@/lib/data/commune-population";

/**
 * Records one finished internal search. Outside /api/search on purpose: the "search" rate-limit
 * tier counts the queries themselves, and a log beacon must not eat into it.
 *
 * Nothing identifying is stored: no IP, no session, no user agent. A failure to record answers
 * 204 like a success, because the reader has already moved on and nothing in the UI waits on it.
 */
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

  return withValidation(searchLogSchema, async (_req, _ctx, body) => {
    try {
      await db.searchQueryLog.create({ data: body });
    } catch (error) {
      if (!isMissingTableError(error)) throw error;
    }
    return new NextResponse(null, { status: 204 });
  })(request, context);
});
