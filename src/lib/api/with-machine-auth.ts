import { env } from "@/config/env/server";
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { describeRequest } from "./with-public-route";

type RouteContext = { params: Promise<Record<string, string>> };

type RouteHandler = (request: NextRequest, context: RouteContext) => Promise<NextResponse>;

/** A shorter secret is treated as not configured: the route stays closed. */
const MIN_SECRET_LENGTH = 32;

/**
 * Why a call is refused, or null when it may pass. Exported for tests. The secret checks come
 * first: while the route is not configured, no token can open it.
 */
export function refusalReason(secret: string | undefined, token: string): string | null {
  if (!secret) return "secret non défini";
  if (secret.length < MIN_SECRET_LENGTH) return `secret trop court (${secret.length} caractères)`;
  if (secret === env.ADMIN_PASSWORD) return "secret identique au mot de passe admin";
  if (!token) return "jeton absent (ni Bearer ni X-Machine-Token)";
  // Same comparison as `auth-token.ts`: equal lengths first, then constant time.
  const received = Buffer.from(token);
  const expected = Buffer.from(secret);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return `jeton différent (reçu ${token.length} caractères, attendu ${secret.length})`;
  }
  return null;
}

/** The token the caller presents: the Bearer of `Authorization`, else `X-Machine-Token`. */
export function presentedToken(headers: Headers): string {
  const authorization = headers.get("authorization") ?? "";
  if (authorization.startsWith("Bearer ")) return authorization.slice(7);
  return headers.get("x-machine-token") ?? "";
}

/**
 * HOF wrapper for a route called by a machine (a scheduled routine), on the model of
 * `withAdminAuth`. The caller presents `Authorization: Bearer <token>`, or the token alone in
 * `X-Machine-Token` when an outbound proxy on its side drops the `Authorization` header (as the
 * egress proxy of the cloud routines does).
 *
 * One token, one right: each route passes the getter of its own secret, so a token opens the
 * route it was issued for and nothing else. The route answers 401 while its secret is unset,
 * too short, or the same value as the admin password: the admin credential never works here.
 */
export function withMachineAuth(
  getSecret: () => string | undefined,
  handler: RouteHandler
): RouteHandler {
  return async (request, context) => {
    const secret = getSecret();
    const token = presentedToken(request.headers);
    const refus = refusalReason(secret, token);
    if (refus) {
      // The reason goes to the server log only, never to the caller, and never a value: it
      // tells a misconfigured secret (unset, too short, admin password) from a wrong token.
      console.warn("[machine-auth] 401", `${describeRequest(request)}:`, refus);
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }
    try {
      return await handler(request, context);
    } catch (error) {
      // Same split as the public wrapper: an URL carrying `%s` must not consume `error`.
      console.error("[API Error]", `${describeRequest(request)}:`, error);
      return NextResponse.json({ error: "Erreur interne" }, { status: 500 });
    }
  };
}
