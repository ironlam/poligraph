import "server-only";
import { Prisma } from "@/generated/prisma";
import { db } from "@/lib/db";
import { parseSearchQuery, searchWithFallback, SEARCH_FIELDS } from "@/lib/search/engine";
import { DEPARTMENTS } from "@/config/departments";
import { REGIONS, getRegionForDepartment } from "@/config/regions";
import {
  type DepartmentRef,
  type RegionRef,
  departmentRef,
  regionRef,
} from "@/lib/data/territoires";

// ═══ Search ═════════════════════════════════════════════════════

export interface TerritoireSearchResult {
  communes: Array<{
    inseeCode: string;
    name: string;
    postalCodes: string[];
    population: number | null;
    department: DepartmentRef;
  }>;
  departements: DepartmentRef[];
  regions: RegionRef[];
}

const SEARCH_COMMUNE_LIMIT = 5;

const SEARCH_GROUP_LIMIT = 3;

/** A postal code shared by many communes must return all of them; this bounds the worst case. */
const POSTAL_CODE_LIMIT = 100;

function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type CommuneSearchRow = {
  id: string;
  name: string;
  postalCodes: string[];
  population: number | null;
  departmentCode: string;
};

const COMMUNE_SEARCH_SELECT = {
  id: true,
  name: true,
  postalCodes: true,
  population: true,
  departmentCode: true,
} as const;

async function searchCommunes(
  query: string,
  nameLimit = SEARCH_COMMUNE_LIMIT
): Promise<CommuneSearchRow[]> {
  if (/^\d{5}$/.test(query) || /^2[AB]\d{3}$/i.test(query)) {
    const code = query.toUpperCase();
    const byPostal = /^\d{5}$/.test(code)
      ? await db.commune.findMany({
          where: { postalCodes: { has: code } },
          select: COMMUNE_SEARCH_SELECT,
          orderBy: { name: "asc" },
          take: POSTAL_CODE_LIMIT,
        })
      : [];
    const byInsee = await db.commune.findUnique({
      where: { id: code },
      select: COMMUNE_SEARCH_SELECT,
    });
    return byInsee && !byPostal.some((c) => c.id === byInsee.id)
      ? [byInsee, ...byPostal]
      : byPostal;
  }

  // Shared engine (lib/search/engine): accents and hyphens folded, words in any order, typo
  // pass ("marseile") when nothing matches. A name starting with the text comes first.
  const parsed = parseSearchQuery(query, "name");
  if (!parsed) return [];
  const { rows } = await searchWithFallback(SEARCH_FIELDS.communeName, parsed, ({ where, order }) =>
    db.$queryRaw<CommuneSearchRow[]>(Prisma.sql`
      SELECT c."id", c."name", c."postalCodes", c."population", c."departmentCode"
      FROM "Commune" c
      WHERE ${where}
      ORDER BY ${order}, c."population" DESC NULLS LAST
      LIMIT ${nameLimit}
    `)
  );
  return rows;
}

/** Pure: departments matching a name or a code. Bounded by the config. */
export function matchDepartements(query: string): DepartmentRef[] {
  const folded = fold(query);
  if (!folded) return [];
  const code = query.trim().toUpperCase();
  const exact = DEPARTMENTS[code] ? [code] : [];
  // Exact name first, then prefix, then substring: "loire" must surface Loire before Haute-Loire.
  const rank = (name: string) => (name === folded ? 0 : name.startsWith(folded) ? 1 : 2);
  const byName = Object.entries(DEPARTMENTS)
    .filter(([c, d]) => !exact.includes(c) && fold(d.name).includes(folded))
    .sort(([, a], [, b]) => rank(fold(a.name)) - rank(fold(b.name)))
    .map(([c]) => c);
  return [...exact, ...byName].slice(0, SEARCH_GROUP_LIMIT).map(departmentRef);
}

/** Pure: regions matching a name. Bounded by the config. */
export function matchRegions(query: string): RegionRef[] {
  const folded = fold(query);
  if (!folded) return [];
  return REGIONS.filter((r) => fold(r.name).includes(folded))
    .slice(0, SEARCH_GROUP_LIMIT)
    .map((r) => regionRef(r)!);
}

export interface CommuneSuggestion {
  inseeCode: string;
  name: string;
  postalCodes: string[];
  population: number | null;
}

/** Suggestions returned for one keystroke. */
export const COMMUNE_SUGGESTIONS_LIMIT = 8;

const SUGGESTION_QUERY_MAX = 80;

/**
 * Communes of one department matching what is being typed, for the search field of the
 * department page. Accents, case and hyphens are folded; a name starting with the text comes
 * before a name that only contains it, then the larger commune first. A 5-digit text is read as a
 * postal code. Never cached (free text), always bounded, and scoped to a known department so the
 * accent-folding scan reads a few hundred rows at most.
 */
/** Shared engine, scoped to one department: a few hundred rows at most. */
async function suggestByName(departmentCode: string, query: string): Promise<CommuneSearchRow[]> {
  const parsed = parseSearchQuery(query, "name");
  if (!parsed) return [];
  const { rows } = await searchWithFallback(SEARCH_FIELDS.communeName, parsed, ({ where, order }) =>
    db.$queryRaw<CommuneSearchRow[]>(Prisma.sql`
      SELECT c."id", c."name", c."postalCodes", c."population", c."departmentCode"
      FROM "Commune" c
      WHERE c."departmentCode" = ${departmentCode}
        AND ${where}
      ORDER BY ${order}, c."population" DESC NULLS LAST, c."name" ASC
      LIMIT ${COMMUNE_SUGGESTIONS_LIMIT}
    `)
  );
  return rows;
}

export async function suggestCommunesInDepartement(
  departmentCode: string,
  rawQuery: string
): Promise<CommuneSuggestion[]> {
  const query = rawQuery.trim().slice(0, SUGGESTION_QUERY_MAX);
  if (!Object.hasOwn(DEPARTMENTS, departmentCode) || query.length < 2) return [];

  const rows = /^\d{5}$/.test(query)
    ? await db.commune.findMany({
        where: { departmentCode, postalCodes: { has: query } },
        select: COMMUNE_SEARCH_SELECT,
        orderBy: [{ population: { sort: "desc", nulls: "last" } }, { name: "asc" }],
        take: COMMUNE_SUGGESTIONS_LIMIT,
      })
    : await suggestByName(departmentCode, query);
  return rows.map((row) => ({
    inseeCode: row.id,
    name: row.name,
    postalCodes: row.postalCodes,
    population: row.population,
  }));
}

/**
 * Free-text search across communes (name, postal code, INSEE code), departments and regions.
 * Never cached: the key would be unbounded (AGENTS.md §5). Every query is bounded.
 */
export async function searchTerritoires(rawQuery: string): Promise<TerritoireSearchResult> {
  const query = rawQuery.trim().slice(0, 80);
  if (query.length < 2) return { communes: [], departements: [], regions: [] };

  const communes = await searchCommunes(query);
  return {
    communes: communes.map((c) => ({
      inseeCode: c.id,
      name: c.name,
      postalCodes: c.postalCodes,
      population: c.population,
      department: departmentRef(c.departmentCode),
    })),
    departements: matchDepartements(query),
    regions: matchRegions(query),
  };
}

export interface TerritoireSuggestions {
  communes: TerritoireSearchResult["communes"];
  /** Only departments with a page: the overseas codes without communes (984, 989) are left out. */
  departements: Array<DepartmentRef & { slug: string; regionName: string | null }>;
  regions: RegionRef[];
}

/** Communes shown while typing on the Territoires search; departments and regions keep 3. */
export const TERRITOIRE_SUGGESTION_COMMUNES = 6;

/**
 * What the Territoires search field suggests while typing: the same matching as
 * `searchTerritoires` (shared engine on the indexed normalized name, postal and INSEE codes), cut
 * shorter. Communes come by relevance, then the larger first; a typed INSEE code stays first,
 * then the communes of a postal code by population. Never cached (free text), always bounded.
 */
export async function suggestTerritoires(rawQuery: string): Promise<TerritoireSuggestions> {
  const query = rawQuery.trim().slice(0, SUGGESTION_QUERY_MAX);
  if (query.length < 2) return { communes: [], departements: [], regions: [] };

  let rows = await searchCommunes(query, TERRITOIRE_SUGGESTION_COMMUNES);
  if (/^\d{5}$/.test(query) || /^2[AB]\d{3}$/i.test(query)) {
    // Code path: at most 100 rows of one postal code, sorted here so the cut keeps the larger.
    const code = query.toUpperCase();
    rows = [...rows]
      .sort(
        (a, b) =>
          Number(b.id === code) - Number(a.id === code) ||
          (b.population ?? -1) - (a.population ?? -1) ||
          a.name.localeCompare(b.name, "fr")
      )
      .slice(0, TERRITOIRE_SUGGESTION_COMMUNES);
  }
  return {
    communes: rows.map((c) => ({
      inseeCode: c.id,
      name: c.name,
      postalCodes: c.postalCodes,
      population: c.population,
      department: departmentRef(c.departmentCode),
    })),
    departements: matchDepartements(query)
      .filter((d): d is DepartmentRef & { slug: string } => d.slug !== null)
      .map((d) => ({ ...d, regionName: getRegionForDepartment(d.code)?.name ?? null })),
    regions: matchRegions(query),
  };
}
