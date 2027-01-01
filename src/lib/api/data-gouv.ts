import { z } from "zod/v4";
import { USER_AGENT } from "@/config/site";

/**
 * data.gouv.fr client: the datasets of one organisation, and the download of their files.
 * Only data.gouv.fr hosts are fetched, so a resource URL found in a dataset can never point the
 * importer at another server.
 */

const API_BASE = "https://www.data.gouv.fr/api/1";
const ALLOWED_HOSTS = new Set(["www.data.gouv.fr", "static.data.gouv.fr"]);
const TIMEOUT_MS = 30_000;
/** Pages of 100 datasets read at most: the Arcom had 22 datasets on 2027-01-01. */
const MAX_PAGES = 5;

const ResourceSchema = z.object({
  id: z.string(),
  title: z.string(),
  format: z.string().nullish(),
  url: z.string(),
  last_modified: z.string(),
});

const DatasetSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  license: z.string().nullish(),
  organization: z.object({ id: z.string() }).nullish(),
  resources: z.array(ResourceSchema),
});

const PageSchema = z.object({
  data: z.array(DatasetSchema),
  next_page: z.string().nullish(),
});

export type DataGouvResource = z.infer<typeof ResourceSchema>;
export type DataGouvDataset = z.infer<typeof DatasetSchema>;

function assertDataGouvUrl(url: string): URL {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error(`Adresse hors de data.gouv.fr refusée : ${parsed.hostname}`);
  }
  return parsed;
}

async function get(url: string): Promise<Response> {
  const response = await fetch(assertDataGouvUrl(url), {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json, text/csv, */*" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    // A redirect could leave data.gouv.fr: refused, like any other host.
    redirect: "error",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} pour ${url}`);
  return response;
}

/** Every dataset the organisation publishes, as data.gouv.fr lists them. */
export async function listOrganizationDatasets(organizationId: string): Promise<DataGouvDataset[]> {
  const datasets: DataGouvDataset[] = [];
  let next: string | null | undefined =
    `${API_BASE}/organizations/${encodeURIComponent(organizationId)}/datasets/?page_size=100`;
  for (let page = 0; next && page < MAX_PAGES; page++) {
    const parsed = PageSchema.parse(await (await get(next)).json());
    datasets.push(...parsed.data);
    next = parsed.next_page;
  }
  if (next) throw new Error(`Plus de ${MAX_PAGES} pages de jeux de données : lecture interrompue`);
  return datasets;
}

/** The bytes of a file, cancelled past `maxBytes` so an oversized answer is never held whole. */
export async function downloadDataGouvFile(url: string, maxBytes: number): Promise<Uint8Array> {
  const response = await get(url);
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error(`Fichier de plus de ${maxBytes} octets refusé : ${url}`);
    }
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}
