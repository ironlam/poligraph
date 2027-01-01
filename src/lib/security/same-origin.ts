import type { NextRequest } from "next/server";

/**
 * A browser always sends Origin on a POST: a different origin is not one of our forms. A request
 * without Origin (a server, a test) passes; the route keeps its other checks.
 */
export function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}
