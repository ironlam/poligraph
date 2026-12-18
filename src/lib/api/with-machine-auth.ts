import { env } from "@/config/env/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { describeRequest } from "./with-public-route";

type RouteContext = { params: Promise<Record<string, string>> };

type RouteHandler = (request: NextRequest, context: RouteContext) => Promise<NextResponse>;

/** A shorter secret is treated as not configured: the route stays closed. */
const MIN_SECRET_LENGTH = 32;

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * HOF wrapper for a route called by a machine (a scheduled routine), on the model of
 * `withAdminAuth`. The caller presents `Authorization: Bearer <token>`.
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
    const header = request.headers.get("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const configured =
      !!secret && secret.length >= MIN_SECRET_LENGTH && secret !== env.ADMIN_PASSWORD;
    // Compared as digests: equal lengths for timingSafeEqual, whatever the caller sent.
    if (!configured || !timingSafeEqual(digest(token), digest(secret))) {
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
