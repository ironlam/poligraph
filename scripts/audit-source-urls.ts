/**
 * Probe the external source endpoints used by sync services.
 *
 * This deliberately keeps a concrete, small URL inventory. Dynamic URLs
 * generated from database rows are represented by the stable listing or API
 * endpoint that supplies them.
 */

import { RSS_FEEDS } from "../src/lib/api/rss";
import { USER_AGENT } from "@/config/site";
import { ASSEMBLY_ORGANE_REFS_SOURCE_URL } from "@/config/parliamentaryGroups";
import { AN_ACTIVE_DEPUTIES_SOURCE_URL } from "@/lib/parlement/an-active-deputies";
import { AN_DEPORTS_URL } from "@/lib/interests/deports";
import { AMENDMENTS_ZIP_URL } from "@/services/sync/amendments-an/download";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_PROBE_BYTES = 4096;
const MIN_RESPONSE_BYTES = 512;
/** Words of a maintenance page, read in the first bytes of a page served as HTML. */
const MAINTENANCE_PATTERN =
  /en maintenance|en cours de maintenance|maintenance en cours|op[ée]ration de maintenance|under maintenance/i;

export interface SourceUrl {
  url: string;
  service: string;
  /** `html` is the only kind whose normal answer is a web page; any other kind answering HTML is a fault. */
  kind: "csv" | "api" | "rss" | "zip" | "html";
  requiresApiKey?: boolean;
}

export interface ProbeResult extends SourceUrl {
  status: number | null;
  method: "HEAD" | "GET" | "SKIP";
  bytes: number | null;
  redirected: boolean;
  location: string | null;
  /** Last URL reached through followed data.gouv.fr redirects, null when none was followed. */
  followedTo: string | null;
  /** Media type of the last response, without parameters, null when the host sent none. */
  contentType: string | null;
  /** The bytes read carry the words of a maintenance page. */
  maintenance: boolean;
  error: string | null;
  skipped: boolean;
}

const DATA_GOUV_SOURCES: SourceUrl[] = [
  {
    url: "https://static.data.gouv.fr/resources/historique-des-gouvernements-de-la-veme-republique/20250313-105416/liste-membres-gouvernements-5eme-republique.csv",
    service: "sync:gouvernement",
    kind: "csv",
  },
  {
    url: "https://www.data.gouv.fr/api/1/datasets/repertoire-national-des-elus-1/",
    service: "sync:rne (maires et arrondissements, catalogue)",
    kind: "api",
  },
  {
    url: "https://www.data.gouv.fr/api/1/datasets/r/ea5d6bc3-37d0-4884-a437-155a90c3e05f",
    service: "sync:rne (communes enrichies)",
    kind: "csv",
  },
  {
    // Same stable link as DEFAULT_CSV_URL in src/services/sync/candidatures.ts: the dated file
    // it used to probe was replaced on data.gouv.fr and answered 404 while the sync still worked.
    url: "https://www.data.gouv.fr/api/1/datasets/r/b929c2a4-18ec-4e8b-bc37-2ff346a867cd",
    service: "sync:candidatures (municipales 2026, tour 1)",
    kind: "csv",
  },
  {
    url: "https://www.data.gouv.fr/fr/datasets/r/4feeef01-24f7-4d5a-914f-8aa806f31ec2",
    service: "sync:resultats-csv (municipales 2026, tour 1)",
    kind: "csv",
  },
  {
    url: "https://www.data.gouv.fr/fr/datasets/r/6ff67a28-01bf-459e-beca-dd7aa8132dc1",
    service: "sync:resultats-csv (municipales 2026, tour 2)",
    kind: "csv",
  },
  {
    url: "https://www.data.gouv.fr/fr/datasets/r/5129e7cf-2999-4eaf-8dd7-3bcda37bd0a3",
    service: "sync:municipales-2020 (tour 1, grandes communes)",
    kind: "csv",
  },
  {
    url: "https://www.data.gouv.fr/fr/datasets/r/dacfcb29-7e58-4326-9d34-8ea7c5a9466c",
    service: "sync:municipales-2020 (tour 1, petites communes)",
    kind: "csv",
  },
  {
    url: "https://www.data.gouv.fr/fr/datasets/r/e7cae0aa-5e36-4370-b724-6f233014d0d6",
    service: "sync:municipales-2020 (tour 2, grandes communes)",
    kind: "csv",
  },
  {
    url: "https://www.data.gouv.fr/fr/datasets/r/7a5faf5f-7e3b-4de6-9f1d-a8e3ad176476",
    service: "sync:municipales-2020 (tour 2, petites communes)",
    kind: "csv",
  },
  {
    url: "https://www.data.gouv.fr/fr/datasets/r/f736f325-d42b-4ccf-a82c-e97122bc4861",
    service: "sync:municipales-2020 (élus)",
    kind: "csv",
  },
  {
    url: "https://www.data.gouv.fr/api/1/datasets/r/936f6d38-5969-46e5-8b9d-c7646d6390ec",
    service: "sync:municipales-2014 (tour 1)",
    kind: "csv",
  },
  {
    url: "https://www.data.gouv.fr/api/1/datasets/r/28ed59fd-d285-42f1-9eb6-d82ff2eaa4b3",
    service: "sync:municipales-2014 (tour 2)",
    kind: "csv",
  },
  {
    url: "https://data.senat.fr/data/dosleg/ppl.csv",
    service: "sync:legislation-senat (PPL)",
    kind: "csv",
  },
  {
    url: "https://data.senat.fr/data/dosleg/rapports.csv",
    service: "sync:legislation-senat (rapports)",
    kind: "csv",
  },
];

/**
 * During a maintenance the Assemblée answers 200 with a small HTML page in place of every file,
 * larger than MIN_RESPONSE_BYTES: only the media type and the page words give it away. The syncs
 * that keep their URL private (behind a module that opens the database) read legislature 17 too:
 * a new legislature changes them and this base together.
 */
const AN_OPEN_DATA = "https://data.assemblee-nationale.fr/static/openData/repository/17";

const STATIC_SOURCES: SourceUrl[] = [
  {
    url: AN_ACTIVE_DEPUTIES_SOURCE_URL,
    service: "sync:assemblee (députés en exercice, AMO10)",
    kind: "zip",
  },
  {
    url: ASSEMBLY_ORGANE_REFS_SOURCE_URL,
    service: "sync:an-organes (AMO30)",
    kind: "zip",
  },
  {
    url: `${AN_OPEN_DATA}/loi/scrutins/Scrutins.json.zip`,
    service: "sync:scrutins-an",
    kind: "zip",
  },
  {
    url: AMENDMENTS_ZIP_URL,
    service: "sync:daily (amendements AN)",
    kind: "zip",
  },
  {
    url: `${AN_OPEN_DATA}/loi/dossiers_legislatifs/Dossiers_Legislatifs.json.zip`,
    service: "sync:legislation (dossiers AN)",
    kind: "zip",
  },
  {
    url: `${AN_OPEN_DATA}/vp/syceronbrut/syseron.xml.zip`,
    service: "sync:debate-transcripts (comptes rendus AN)",
    kind: "zip",
  },
  {
    url: AN_DEPORTS_URL,
    service: "sync:deports (registre AN)",
    kind: "html",
  },
  {
    url: "https://www.senat.fr/api-senat/senateurs.json",
    service: "sync:senat (sénateurs)",
    kind: "api",
  },
  {
    url: "https://www.senat.fr/scrutin-public/scr2024.html",
    service: "sync:scrutins-senat (liste de session)",
    kind: "html",
  },
  {
    url: "https://www.senat.fr/scrutin-public/2024/scr2024-1.html",
    service: "sync:scrutins-senat (scrutin HTML)",
    kind: "html",
  },
  {
    url: "https://www.senat.fr/scrutin-public/2024/scr2024-1.json",
    service: "sync:scrutins-senat (scrutin JSON)",
    kind: "api",
  },
  {
    url: "https://www.hatvp.fr/livraison/opendata/liste.csv",
    service: "sync:hatvp (liste open-data)",
    kind: "csv",
  },
  {
    url: "https://factchecktools.googleapis.com/v1alpha1/claims:search",
    service: "sync:factchecks (Google Fact Check Tools API)",
    kind: "api",
    requiresApiKey: true,
  },
];

export const SOURCE_URLS: SourceUrl[] = [
  ...DATA_GOUV_SOURCES,
  ...STATIC_SOURCES,
  ...RSS_FEEDS.map((feed) => ({
    url: feed.url,
    service: `sync:press (RSS ${feed.id})`,
    kind: "rss" as const,
  })),
];

/**
 * data.gouv.fr publishes stable resource links (`/datasets/r/<id>`) that answer with a redirect to
 * the latest dated file, and moved `/fr/datasets/r/` to `/api/1/datasets/r/`. The syncs follow
 * those redirects by design: flagging them made most of the weekly report noise (#883). A redirect
 * is followed only while it stays on these hosts; any other redirect is still reported.
 */
const FOLLOWED_REDIRECT_HOSTS = new Set([
  "www.data.gouv.fr",
  "data.gouv.fr",
  "static.data.gouv.fr",
]);
const MAX_FOLLOWED_REDIRECTS = 5;

/** One more try after a network error or a 5xx: a single blip should not open an alert. */
const RETRY_DELAY_MS = 3_000;

function acceptHeader(source: SourceUrl): string {
  return source.kind === "rss" ? "application/rss+xml, application/xml" : "*/*";
}

function requestUrl(source: SourceUrl): string {
  if (!source.requiresApiKey) return source.url;
  const url = new URL(source.url);
  url.searchParams.set("query", "Macron");
  url.searchParams.set("languageCode", "fr");
  url.searchParams.set("pageSize", "1");
  url.searchParams.set("key", process.env.GOOGLE_FACTCHECK_API_KEY ?? "");
  return url.toString();
}

/**
 * Run one request under the probe deadline, body reading included: a source that sends its headers
 * and then stalls must not hold up the sources probed after it.
 */
async function withDeadline<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await work(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

function sendRequest(
  url: string,
  init: { method: "HEAD" | "GET"; accept: string; range?: boolean; signal: AbortSignal }
): Promise<Response> {
  // Two literal calls: the outbound identity guard reads the headers object at the call site.
  if (init.range) {
    return fetch(url, {
      method: init.method,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: init.accept,
        Range: `bytes=0-${MAX_PROBE_BYTES - 1}`,
      },
      signal: init.signal,
      redirect: "manual",
    });
  }
  return fetch(url, {
    method: init.method,
    headers: { "User-Agent": USER_AGENT, Accept: init.accept },
    signal: init.signal,
    redirect: "manual",
  });
}

async function readProbeBytes(response: Response): Promise<{ bytes: number; text: string }> {
  if (!response.body) return { bytes: 0, text: "" };
  const reader = response.body.getReader();
  // Decoded as UTF-8 without a final flush: only the ASCII words of a maintenance page are searched.
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (bytes < MAX_PROBE_BYTES) {
      const chunk = await reader.read();
      if (chunk.done) break;
      // A host that ignores Range may send everything in one chunk: keep only the probed bytes.
      const value = chunk.value.subarray(0, MAX_PROBE_BYTES - bytes);
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return { bytes, text };
}

/** The text opens on an XML feed root, after an optional BOM, prolog, comments or instructions. */
function startsWithFeedRoot(text: string): boolean {
  // A plain scan rather than one pattern: nested repetitions over comments backtrack exponentially.
  let rest = text.replace(/^\uFEFF/, "");
  for (;;) {
    rest = rest.trimStart();
    let close: string;
    if (rest.startsWith("<?")) close = "?>";
    else if (rest.startsWith("<!--")) close = "-->";
    else break;
    const end = rest.indexOf(close);
    if (end === -1) return false;
    rest = rest.slice(end + close.length);
  }
  return /^<(?:rss|feed|rdf:RDF)\b/i.test(rest);
}

/**
 * A page served as HTML that carries maintenance words. A feed mislabelled as HTML is recognised by
 * its XML root first: an item titled "en maintenance" must not pass for a maintenance page.
 */
export function isMaintenancePage(source: SourceUrl, type: string | null, text: string): boolean {
  if (type !== "text/html") return false;
  if (source.kind === "rss" && startsWithFeedRoot(text)) return false;
  return MAINTENANCE_PATTERN.test(text);
}

function mediaType(response: Response): string | null {
  const header = response.headers.get("content-type");
  return header ? header.split(";")[0]!.trim().toLowerCase() : null;
}

export function isFollowedRedirect(status: number, location: string | null, from: string): boolean {
  if (status < 300 || status >= 400 || !location) return false;
  try {
    const target = new URL(location, from);
    return target.protocol === "https:" && FOLLOWED_REDIRECT_HOSTS.has(target.hostname);
  } catch {
    return false;
  }
}

function contentLength(response: Response): number | null {
  const header = response.headers.get("content-length");
  if (header === null) return null;
  const value = Number(header);
  return Number.isFinite(value) ? value : null;
}

interface Probe {
  url: string;
  response: Response;
  method: "HEAD" | "GET";
  bytes: number | null;
  maintenance: boolean;
}

/**
 * HEAD first, GET when HEAD says too little: no length, or a length too small to trust (some
 * hosts answer HEAD with `content-length: 0` and serve the full feed on GET). An API keyed by
 * query string goes straight to GET: Google answers 404 to a HEAD on a GET-only method.
 * A response announced as HTML is always read, to tell a maintenance page from the expected page.
 */
async function probeOnce(source: SourceUrl, url: string): Promise<Probe> {
  const accept = acceptHeader(source);
  if (!source.requiresApiKey) {
    const head = await withDeadline(async (signal) => {
      const response = await sendRequest(url, { method: "HEAD", accept, signal });
      await response.body?.cancel().catch(() => undefined);
      return response;
    });
    const headBytes = contentLength(head);
    const isSuccess = head.status >= 200 && head.status < 300;
    const headIsEnough = headBytes !== null && headBytes >= MIN_RESPONSE_BYTES;
    const headUnsupported = head.status === 405 || head.status === 501;
    const headIsHtml = mediaType(head) === "text/html";
    if (!headUnsupported && (!isSuccess || (headIsEnough && !headIsHtml))) {
      return { url, response: head, method: "HEAD", bytes: headBytes, maintenance: false };
    }
  }

  return withDeadline(async (signal) => {
    const get = await sendRequest(url, { method: "GET", accept, range: true, signal });
    const read = await readProbeBytes(get);
    return {
      url,
      response: get,
      method: "GET",
      bytes: Math.max(read.bytes, contentLength(get) ?? 0),
      maintenance: isMaintenancePage(source, mediaType(get), read.text),
    };
  });
}

async function probeFollowingDataGouv(source: SourceUrl): Promise<Probe & { hops: string[] }> {
  const hops: string[] = [];
  let probe = await probeOnce(source, requestUrl(source));
  while (
    hops.length < MAX_FOLLOWED_REDIRECTS &&
    isFollowedRedirect(probe.response.status, probe.response.headers.get("location"), probe.url)
  ) {
    const next = new URL(probe.response.headers.get("location")!, probe.url).toString();
    hops.push(next);
    probe = await probeOnce(source, next);
  }
  return { ...probe, hops };
}

function isTransient(status: number | null): boolean {
  return status === null || status >= 500;
}

async function probeAttempt(source: SourceUrl): Promise<ProbeResult> {
  try {
    const { response, method, bytes, hops, maintenance } = await probeFollowingDataGouv(source);
    return {
      ...source,
      status: response.status,
      method,
      bytes,
      redirected: response.status >= 300 && response.status < 400,
      location: response.headers.get("location"),
      followedTo: hops.at(-1) ?? null,
      contentType: mediaType(response),
      maintenance,
      error: null,
      skipped: false,
    };
  } catch (error) {
    return {
      ...source,
      status: null,
      method: "GET",
      bytes: null,
      redirected: false,
      location: null,
      followedTo: null,
      contentType: null,
      maintenance: false,
      error: error instanceof Error ? error.message : String(error),
      skipped: false,
    };
  }
}

export async function probeSource(
  source: SourceUrl,
  retryDelayMs: number = RETRY_DELAY_MS
): Promise<ProbeResult> {
  if (source.requiresApiKey && !process.env.GOOGLE_FACTCHECK_API_KEY) {
    return {
      ...source,
      status: null,
      method: "SKIP",
      bytes: null,
      redirected: false,
      location: null,
      followedTo: null,
      contentType: null,
      maintenance: false,
      error: "GOOGLE_FACTCHECK_API_KEY absent",
      skipped: true,
    };
  }

  const first = await probeAttempt(source);
  if (!isTransient(first.status)) return first;
  await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
  return probeAttempt(source);
}

/**
 * A file or an API answered with a web page: a maintenance or error page served as 200. Feeds are
 * left out: some send a loose media type for a valid feed, and the press sync reads them anyway.
 */
export function servesHtmlInsteadOfData(result: ProbeResult): boolean {
  const isSuccess = result.status !== null && result.status >= 200 && result.status < 300;
  const expectsData = result.kind === "zip" || result.kind === "csv" || result.kind === "api";
  return isSuccess && expectsData && result.contentType === "text/html";
}

export function isFailure(result: ProbeResult): boolean {
  if (result.skipped) return false;
  return (
    result.status === null ||
    result.status < 200 ||
    result.status >= 300 ||
    result.redirected ||
    (result.bytes !== null && result.bytes < MIN_RESPONSE_BYTES) ||
    servesHtmlInsteadOfData(result) ||
    result.maintenance
  );
}

function pageFault(result: ProbeResult): string {
  if (result.maintenance) return " page de maintenance";
  if (servesHtmlInsteadOfData(result)) return " page HTML au lieu du fichier";
  return "";
}

function formatResult(result: ProbeResult): string {
  if (result.skipped) return `SKIP ${result.service}: ${result.error}`;
  const status = result.status === null ? "ERR" : String(result.status);
  const size = result.bytes === null ? "taille inconnue" : `${result.bytes} octets`;
  const redirect = result.redirected ? ` redirection vers ${result.location ?? "?"}` : "";
  const followed = result.followedTo ? ` via ${result.followedTo}` : "";
  const error = result.error ? ` ${result.error}` : "";
  const page = pageFault(result);
  const verdict = isFailure(result) ? "FAIL" : "OK";
  return `${verdict} ${status} ${size}${redirect}${page} ${result.service}: ${result.url}${followed}${error}`;
}

async function main(): Promise<void> {
  const serviceFilter = process.argv.find((arg) => arg.startsWith("--service="))?.slice(10);
  const sources = serviceFilter
    ? SOURCE_URLS.filter((source) => source.service.includes(serviceFilter))
    : SOURCE_URLS;

  if (sources.length === 0) {
    throw new Error(`Aucune source ne correspond à --service=${serviceFilter}`);
  }

  const results: ProbeResult[] = [];
  for (const source of sources) {
    const result = await probeSource(source);
    results.push(result);
    console.log(formatResult(result));
  }

  const failures = results.filter(isFailure);
  console.log(`\n${results.length} source(s) sondée(s), ${failures.length} échec(s).`);
  if (failures.length > 0) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
