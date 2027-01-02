// Public URLs of the Territoires section (#1052). Departments moved from /departements to
// /territoires/departements: next.config.ts redirects the old URLs (308, query string kept).

import { TERRITOIRES_DEPARTEMENTS_PATH } from "@/config/routes";

export {
  TERRITOIRES_PATH,
  TERRITOIRES_REGIONS_ANCHOR,
  TERRITOIRES_DEPARTEMENTS_PATH,
} from "@/config/routes";
/** Server-rendered search results: dynamic, so kept off the cached entry page. */
export const TERRITOIRES_SEARCH_PATH = "/territoires/recherche";

const INSEE_CODE = "[0-9]{5}|2[AB][0-9]{3}";

/** Same slug as the rest of the site, inlined so this file stays free of imports. */
function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      // Ligatures have no Unicode decomposition: they are spelled out before NFD.
      .replace(/œ/g, "oe")
      .replace(/æ/g, "ae")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
  );
}

/**
 * `/territoires/communes/brest-29019`. The INSEE code is the key; the name in front is there
 * for the reader and is never used to find the commune, but it has to be the right one (see
 * `isCommuneSegment`). Without a name the bare code is
 * returned: that address still answers, by a 308 to the readable one.
 */
export function territoireCommunePath(inseeCode: string, name?: string | null): string {
  const slug = name ? slugify(name) : "";
  return `/territoires/communes/${slug ? `${slug}-` : ""}${encodeURIComponent(inseeCode)}`;
}

/** INSEE code of a commune segment, readable (`brest-29019`) or bare (`29019`). */
export function communeCodeFromSegment(segment: string): string | null {
  const match = decodeURIComponent(segment).match(new RegExp(`(?:^|-)(${INSEE_CODE})$`));
  return match?.[1] ?? null;
}

/**
 * True when the segment is an address of this commune: its readable form, letter for letter, or
 * its bare code. A wrong name in front of the right code is another address: it gets a 404, so
 * a commune answers under one readable address only.
 */
export function isCommuneSegment(segment: string, inseeCode: string, name: string): boolean {
  const decoded = decodeURIComponent(segment);
  return (
    decoded === inseeCode ||
    `/territoires/communes/${decoded}` === territoireCommunePath(inseeCode, name)
  );
}

const LEGACY_COMMUNE_PATH = new RegExp(
  `^/territoires/communes/(${INSEE_CODE})(/elections|/decisions)?/?$`
);

/**
 * A commune address written with the bare code, as published before the readable form: the
 * code and the sub-page to redirect to. Null for a readable address and for anything else.
 */
export function legacyCommunePath(
  pathname: string
): { code: string; suite: "" | "/elections" | "/decisions" } | null {
  const match = pathname.match(LEGACY_COMMUNE_PATH);
  if (!match) return null;
  return { code: match[1]!, suite: (match[2] ?? "") as "" | "/elections" | "/decisions" };
}

export function territoireDepartementPath(slug: string): string {
  return `${TERRITOIRES_DEPARTEMENTS_PATH}/${encodeURIComponent(slug)}`;
}

export function territoireRegionPath(slug: string): string {
  return `/territoires/regions/${encodeURIComponent(slug)}`;
}

/** RSS feed of the fil of a department or a region (lot E). The slug is the page's own. */
export function territoireFluxPath(echelon: "departements" | "regions", slug: string): string {
  return `/api/rss/territoires/${echelon}/${encodeURIComponent(slug)}`;
}

/** Exists only while the commune has at least one published decision (#1052, lot 2). */
export function territoireCommuneDecisionsPath(inseeCode: string, name?: string | null): string {
  return `${territoireCommunePath(inseeCode, name)}/decisions`;
}

/** Page « conseil municipal » of a commune (trial on the communes of 10 000 inhabitants and more). */
export function territoireCommuneConseilPath(inseeCode: string, name?: string | null): string {
  return `${territoireCommunePath(inseeCode, name)}/conseil`;
}

/** Form to report an official document of a session of the council of a commune. */
export function signalerConseilPath(inseeCode: string): string {
  return `/signaler/conseil-municipal?commune=${encodeURIComponent(inseeCode)}`;
}

/** Dedicated page listing every scrutin the commune has results for (#1052). */
export function territoireCommuneElectionsPath(inseeCode: string, name?: string | null): string {
  return `${territoireCommunePath(inseeCode, name)}/elections`;
}

/**
 * Series of "Les comptes de la collectivité" (Territoires v2, lot C). Exists only while the
 * territory has published accounts.
 */
export function territoireCommuneBudgetPath(inseeCode: string, name?: string | null): string {
  return `${territoireCommunePath(inseeCode, name)}/budget`;
}

export function territoireDepartementBudgetPath(slug: string): string {
  return `${territoireDepartementPath(slug)}/budget`;
}

export function territoireRegionBudgetPath(slug: string): string {
  return `${territoireRegionPath(slug)}/budget`;
}

/**
 * `/territoires/intercommunalites/brest-metropole-242900314`. The SIREN is the key, the name in
 * front is for the reader; same rule as the communes (`isIntercommunaliteSegment`).
 */
export function territoireIntercommunalitePath(siren: string, name: string): string {
  const slug = slugify(name);
  return `/territoires/intercommunalites/${slug ? `${slug}-` : ""}${encodeURIComponent(siren)}`;
}

/** Series of its accounts (lot D). Exists only while its accounts are published. */
export function territoireIntercommunaliteBudgetPath(siren: string, name: string): string {
  return `${territoireIntercommunalitePath(siren, name)}/budget`;
}

/** SIREN of an intercommunality segment, readable or bare. */
export function intercommunaliteSirenFromSegment(segment: string): string | null {
  return decodeURIComponent(segment).match(/(?:^|-)([0-9]{9})$/)?.[1] ?? null;
}

/** The readable address letter for letter, or the bare SIREN; anything else is a 404. */
export function isIntercommunaliteSegment(segment: string, siren: string, name: string): boolean {
  const decoded = decodeURIComponent(segment);
  return (
    decoded === siren ||
    `/territoires/intercommunalites/${decoded}` === territoireIntercommunalitePath(siren, name)
  );
}

/**
 * `/territoires/cantons/brest-1-2901` (lot D). The canton code of the national register (`2901`,
 * `97101` overseas) is the key, the name in front is for the reader; same rule as the communes.
 */
export function territoireCantonPath(code: string, name: string): string {
  const slug = slugify(name);
  return `/territoires/cantons/${slug ? `${slug}-` : ""}${encodeURIComponent(code)}`;
}

/** Canton code of a segment, readable or bare. */
export function cantonCodeFromSegment(segment: string): string | null {
  return decodeURIComponent(segment).match(/(?:^|-)([0-9]{4,5})$/)?.[1] ?? null;
}

/** The readable address letter for letter, or the bare code; anything else is a 404. */
export function isCantonSegment(segment: string, code: string, name: string): boolean {
  const decoded = decodeURIComponent(segment);
  return decoded === code || `/territoires/cantons/${decoded}` === territoireCantonPath(code, name);
}

/** Exports, releases and licences of the section. */
export const TERRITOIRES_DONNEES_PATH = "/territoires/donnees";

/** How the notices of the regional audit chambers' reports are chosen and placed. */
export const TERRITOIRES_METHODE_RAPPORTS_CRC_PATH =
  "/territoires/methode/rapports-des-chambres-des-comptes";
