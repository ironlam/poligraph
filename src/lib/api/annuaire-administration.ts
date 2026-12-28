import { USER_AGENT } from "@/config/site";

/**
 * Client of the Annuaire de l'administration (DILA, Licence Ouverte), republished every night.
 * One fixed request: the sheets of the town halls, the departmental councils and the regional
 * councils, with the only columns the site shows. The rows are returned as read: the caller
 * parses each of them.
 */

const EXPORT =
  "https://api-lannuaire.service-public.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/exports/json";

const TYPES = ["mairie", "cg", "cr"];
const COLONNES = [
  "id",
  "nom",
  "pivot",
  "code_insee_commune",
  "adresse",
  "telephone",
  "adresse_courriel",
  "site_internet",
  "plage_ouverture",
  "commentaire_plage_ouverture",
  "url_service_public",
  "date_modification_datetime",
];

export const ANNUAIRE_TIMEOUT_MS = 120_000;
/** The export weighed 56 MB on 2026-12-28 (35 930 sheets). */
export const ANNUAIRE_MAX_BYTES = 150_000_000;

export async function fetchFichesAnnuaire(): Promise<unknown[]> {
  const url = new URL(EXPORT);
  url.searchParams.set(
    "where",
    TYPES.map((type) => `pivot like "\\"type_service_local\\": \\"${type}\\""`).join(" or ")
  );
  url.searchParams.set("select", COLONNES.join(","));
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(ANNUAIRE_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Annuaire de l'administration : HTTP ${response.status}`);
  const texte = await response.text();
  if (texte.length > ANNUAIRE_MAX_BYTES) {
    throw new Error("Annuaire de l'administration : réponse trop grande");
  }
  const lignes: unknown = JSON.parse(texte);
  if (!Array.isArray(lignes)) throw new Error("Annuaire de l'administration : réponse inattendue");
  return lignes;
}
