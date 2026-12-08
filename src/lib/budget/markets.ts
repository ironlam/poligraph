import { z } from "zod";

export const marketDataset =
  "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/decp-2022-marches-valides";
export const directoryUrl = "https://recherche-entreprises.api.gouv.fr/search";
export const marketPageSize = 20;
export const directoryPageSize = 15;
// Explore API limits offset + limit to 10,000. Its CSV export accepts the same filter.
export const lastMarketPage = 10000 / marketPageSize;
export const isBuyerId = (value: string) =>
  typeof value === "string" && /^(?:\d{9}|\d{14})$/.test(value);

const directorySchema = z.object({
  total_pages: z.number().int(),
  results: z.array(
    z.object({
      siren: z.string().regex(/^\d{9}$/),
      nom_complet: z.string(),
      siege: z.object({ libelle_commune: z.string().nullish(), code_postal: z.string().nullish() }),
    })
  ),
});
const marketsSchema = z.object({
  total_count: z.number().int().nonnegative(),
  results: z.array(
    z.object({
      recordid: z.string().regex(/^[a-zA-Z0-9_-]+$/),
      id: z.string(),
      objet: z.string(),
      acheteur_id: z.string(),
      datenotification: z.string().nullable(),
      montant: z.number().nullable(),
      dureemois: z.number().nullable(),
      titulaire_id_1: z.string().nullish(),
      titulaire_typeidentifiant_1: z.string().nullish(),
      titulaire_id_2: z.string().nullish(),
      titulaire_typeidentifiant_2: z.string().nullish(),
      titulaire_id_3: z.string().nullish(),
      titulaire_typeidentifiant_3: z.string().nullish(),
    })
  ),
});
async function fetchPage(url: URL) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    next: { revalidate: 3600 },
  });
  if (!response.ok) throw new Error("Source indisponible (" + response.status + ")");
  return response.json();
}

export async function searchBuyers(name: string, type: string, page: number, commune?: string) {
  const url = new URL(directoryUrl);
  url.searchParams.set(
    "nature_juridique",
    type === "etat"
      ? "7111,7112,7113,7120,7171,7172,7179"
      : type === "commune" || commune
        ? "7210,7229"
        : "7111,7112,7113,7120,7171,7172,7179,7210,7229"
  );
  if (commune) url.searchParams.set("code_commune", commune);
  else url.searchParams.set("q", name);
  url.searchParams.set("per_page", String(directoryPageSize));
  url.searchParams.set("page", String(page));
  return directorySchema.parse(await fetchPage(url));
}

export async function buyerLegalName(identifier: string) {
  const siren = identifier.slice(0, 9);
  const url = new URL(directoryUrl);
  url.search = new URLSearchParams({ q: siren, per_page: "1" }).toString();
  try {
    const directory = directorySchema.parse(await fetchPage(url));
    return directory.results.find((b) => b.siren === siren)?.nom_complet;
  } catch {
    // The verified DECP identifier still identifies the buyer when the directory is offline.
    return undefined;
  }
}

export function marketFilter(identifier: string, object: string, year: string) {
  if (!isBuyerId(identifier)) throw new Error("Identifiant acheteur invalide");
  const filters = [
    identifier.length === 9
      ? `startswith(acheteur_id,"${identifier}")`
      : `acheteur_id="${identifier}"`,
  ];
  if (object.trim()) filters.push(`search(objet,${JSON.stringify(object.trim())})`);
  if (/^\d{4}$/.test(year)) filters.push(`year(datenotification)=${year}`);
  return filters.join(" and ");
}

export async function searchMarkets(
  identifier: string,
  object: string,
  year: string,
  page: number
) {
  const filter = marketFilter(identifier, object, year);
  const url = new URL(marketDataset + "/records");
  url.search = new URLSearchParams({
    where: filter,
    select:
      "recordid,id,objet,acheteur_id,datenotification,montant,dureemois,titulaire_id_1,titulaire_typeidentifiant_1,titulaire_id_2,titulaire_typeidentifiant_2,titulaire_id_3,titulaire_typeidentifiant_3",
    order_by: "datenotification desc, recordid asc",
    limit: String(marketPageSize),
    offset: String((page - 1) * marketPageSize),
  }).toString();
  const csv = new URL(marketDataset + "/exports/csv");
  csv.searchParams.set("where", filter);
  return { ...marketsSchema.parse(await fetchPage(url)), csv: csv.href };
}
