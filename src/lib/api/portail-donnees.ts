import { USER_AGENT } from "@/config/site";
import { VEILLE_PORTAILS, type FichePortail } from "@/config/veille-portails";
import { requetePortail } from "@/lib/territoires/seances-portail";

/**
 * Client of the open-data portals of the sheets (`veille-portails.ts`). The caller passes a
 * sheet, never a URL: the host is one of the closed list (SSRF). A redirect is refused rather
 * than followed, and the body is read under a timeout and a byte ceiling.
 */

export const PORTAIL_TIMEOUT_MS = 20_000;
export const PORTAIL_MAX_BYTES = 2_000_000;
/** Pages of 100 rows read at most; a window of two months of plenary sessions fits in one. */
const PAGES_MAX = 5;

export async function fetchLignesPortail(
  fiche: FichePortail,
  depuis: string
): Promise<Array<Record<string, unknown>>> {
  if (!VEILLE_PORTAILS.includes(fiche)) throw new Error("Fiche hors liste");
  const lignes: Array<Record<string, unknown>> = [];
  for (let page = 0; page < PAGES_MAX; page++) {
    const response = await fetch(requetePortail(fiche, depuis, page * 100), {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(PORTAIL_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`${fiche.portail} a répondu ${response.status}`);
    const texte = await response.text();
    if (texte.length > PORTAIL_MAX_BYTES) throw new Error(`${fiche.portail} : réponse trop grande`);
    const { results } = JSON.parse(texte) as { results?: unknown };
    if (!Array.isArray(results)) throw new Error(`${fiche.portail} : réponse inattendue`);
    lignes.push(...(results as Array<Record<string, unknown>>));
    if (results.length < 100) return lignes;
  }
  // A truncated read would date a session or a budget wrongly: better no read than a partial one.
  throw new Error(`${fiche.portail} : plus de ${PAGES_MAX * 100} lignes, fenêtre à réduire`);
}
