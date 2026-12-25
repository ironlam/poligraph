import { USER_AGENT } from "@/config/site";
import { checkPublicUrl } from "@/lib/api/fetch-public-photo";

/**
 * Read a text page (HTML, robots.txt, sitemap) of a registered campaign site for the measure
 * coverage audit. Addresses come from the site itself (robots.txt, sitemap index, links), so
 * each request, redirects included, must stay on the registered host over https and resolve
 * to a public address (SSRF). Anything else is refused before it is fetched.
 */

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 20_000;
/** Largest sitemap read on 2026-12-25 weighed about 1 MB; a page past this is not a sitemap. */
const MAX_BYTES = 10 * 1024 * 1024;

const hote = (url: URL) => url.hostname.toLowerCase().replace(/^www\./, "");

/** True when `raw` is an https address of the same site as `origine` (`www.` ignored). */
export function estAdresseDuSite(raw: string, origine: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.port && hote(url) === hote(new URL(origine));
  } catch {
    return false;
  }
}

/** Text of the page, or null when it is refused, unreachable, not 200 or too large. */
export async function lireTexteSiteCampagne(raw: string, origine: string): Promise<string | null> {
  let courante = raw;
  for (let saut = 0; saut <= MAX_REDIRECTS; saut++) {
    if (!estAdresseDuSite(courante, origine)) return null;
    const verifiee = await checkPublicUrl(courante);
    if (!(verifiee instanceof URL)) return null;

    let reponse: Response;
    try {
      reponse = await fetch(verifiee, {
        redirect: "manual",
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return null;
    }
    if (reponse.status >= 300 && reponse.status < 400) {
      const location = reponse.headers.get("location");
      if (!location) return null;
      courante = new URL(location, verifiee).toString();
      continue;
    }
    if (reponse.status !== 200) return null;
    if (Number(reponse.headers.get("content-length")) > MAX_BYTES) return null;
    try {
      const texte = await reponse.text();
      return texte.length > MAX_BYTES ? null : texte;
    } catch {
      return null;
    }
  }
  return null;
}
