import { z } from "zod";
import { USER_AGENT } from "@/config/site";

/**
 * Client of the public Bluesky interface, for the posts shown on a candidate's fiche (Territoires
 * v2, D31). Unauthenticated, read-only.
 *
 * The host is fixed and the caller passes a DID from a closed register, never a URL (SSRF). A
 * redirect is refused rather than followed and the call is under a timeout. Nothing is
 * interpreted here: the items leave as unknown values for the caller to validate.
 */

/** The cached host, the one the network asks "public web" readers to use (rate limits guide). */
export const BLUESKY_ORIGIN = "https://public.api.bsky.app";
export const BLUESKY_TIMEOUT_MS = 4000;

const DID = /^did:plc:[a-z2-7]{24}$/;
const feedSchema = z.object({ feed: z.array(z.unknown()) });

/**
 * The latest items of an account's own feed, newest first, replies left out by the network.
 * Reposts are still in there. Throws on a malformed DID, a network failure, a non-200 answer or
 * a body that is not a feed.
 */
export async function lireFilBluesky(did: string, limite: number): Promise<unknown[]> {
  if (!DID.test(did)) throw new Error("Identifiant Bluesky refusé");
  const url = new URL("/xrpc/app.bsky.feed.getAuthorFeed", BLUESKY_ORIGIN);
  url.searchParams.set("actor", did);
  url.searchParams.set("limit", String(limite));
  url.searchParams.set("filter", "posts_no_replies");
  const reponse = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    redirect: "error",
    signal: AbortSignal.timeout(BLUESKY_TIMEOUT_MS),
  });
  if (!reponse.ok) throw new Error(`Bluesky a répondu ${reponse.status}`);
  return feedSchema.parse(await reponse.json()).feed;
}
