import { USER_AGENT } from "@/config/site";
import { readBoundedText } from "@/lib/api/read-bounded";
import { AN_DEPORTS_URL, SENAT_DEPORTS_XLSX_URL } from "@/lib/interests/deports";
import { JsonArrayObjectSplitter } from "@/lib/interests/json-array-stream";

/**
 * Outbound clients for the « Intérêts déclarés » sources. Fixed URLs only: nothing here takes a
 * URL from the data it reads.
 */

export const HATVP_REGISTRY_URL =
  "https://www.hatvp.fr/agora/opendata/agora_repertoire_opendata.json";

const TIMEOUT_MS = 60_000;
/** The HATVP file is streamed: this bounds the whole transfer, not the memory. */
const REGISTRY_TIMEOUT_MS = 15 * 60_000;
/** The AN index of déports weighs a few hundred KB; the Sénat workbook about 15 KB. */
const MAX_PAGE_BYTES = 20 * 1024 * 1024;

async function get(url: string, timeoutMs = TIMEOUT_MS): Promise<Response> {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "follow",
  });
  if (!response.ok) throw new Error(`${url} : HTTP ${response.status}`);
  return response;
}

/**
 * The AN index of déports. The portal answers 200 with a short maintenance page when it is down
 * (seen on 2027-01-01): that page is refused here, so a run never reads "no déport" from it.
 */
export async function fetchAnDeportsHtml(): Promise<string> {
  const response = await get(AN_DEPORTS_URL);
  const html = await readBoundedText(
    response,
    MAX_PAGE_BYTES,
    () => new Error("Index des déports AN trop volumineux")
  );
  if (
    /en cours de maintenance|actuellement en maintenance/i.test(html) &&
    !/Cible\s*:/.test(html)
  ) {
    throw new Error("Site de l'Assemblée nationale en maintenance");
  }
  return html;
}

export async function fetchSenatDeportsXlsx(): Promise<Buffer> {
  const response = await get(SENAT_DEPORTS_XLSX_URL);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_PAGE_BYTES)
    throw new Error("Registre des déports du Sénat trop volumineux");
  return Buffer.from(bytes);
}

/** Each entry of `publications[]` of the HATVP directory, parsed one at a time. */
export async function* streamHatvpRegistryEntries(): AsyncGenerator<unknown> {
  const response = await get(HATVP_REGISTRY_URL, REGISTRY_TIMEOUT_MS);
  if (!response.body) throw new Error("Répertoire HATVP : réponse vide");
  const splitter = new JsonArrayObjectSplitter("publications");
  const decoder = new TextDecoder("utf-8");
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    const text = done ? decoder.decode() : decoder.decode(value, { stream: true });
    for (const json of splitter.push(text)) yield JSON.parse(json) as unknown;
    if (done) break;
  }
  if (!splitter.finished) throw new Error("Répertoire HATVP : fichier tronqué");
}
