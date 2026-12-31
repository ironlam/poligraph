import { USER_AGENT } from "@/config/site";
import { NEWSLETTER_FEED_URL } from "@/config/newsletter";
import { readBoundedText } from "@/lib/api/read-bounded";

/**
 * Client of the public feed of the Poligraph newsletter on Substack. Unauthenticated, read-only.
 *
 * The address is fixed (no caller-supplied URL, so no SSRF), a redirect is refused rather than
 * followed, the call is under a timeout and the body is bounded. Nothing is interpreted here: the
 * XML leaves as text for the caller to parse.
 */

export const SUBSTACK_TIMEOUT_MS = 4000;
/** The feed of a few articles weighs well under 1 MB; anything past this is refused. */
const FEED_MAX_BYTES = 5_000_000;

/** The raw feed. Throws on a network failure, a non-200 answer or an oversized body. */
export async function lireFluxNewsletter(): Promise<string> {
  const reponse = await fetch(NEWSLETTER_FEED_URL, {
    headers: { Accept: "application/rss+xml, application/xml", "User-Agent": USER_AGENT },
    redirect: "error",
    signal: AbortSignal.timeout(SUBSTACK_TIMEOUT_MS),
  });
  if (!reponse.ok) throw new Error(`Substack a répondu ${reponse.status}`);
  if (Number(reponse.headers.get("content-length") ?? 0) > FEED_MAX_BYTES) {
    throw new Error("Flux trop volumineux");
  }
  return readBoundedText(reponse, FEED_MAX_BYTES, () => new Error("Flux trop volumineux"));
}
