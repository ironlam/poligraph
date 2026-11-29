import { db } from "@/lib/db";
import { Prisma, MandateType } from "@/generated/prisma";
import { findDepartmentCode } from "@/config/departments";
import { getPublishedAffairWhere } from "@/lib/affairs/public-filters";
import { orderByIds, searchPoliticianIdsByName } from "@/lib/search/politician-name";

export interface SearchFilters {
  query: string;
  partyId?: string;
  mandateType?: MandateType;
  department?: string;
  hasAffairs?: boolean;
  isActive?: boolean;
}

export interface SearchResult {
  id: string;
  slug: string;
  fullName: string;
  firstName: string;
  lastName: string;
  photoUrl: string | null;
  currentParty: {
    id: string;
    name: string;
    shortName: string;
    color: string | null;
  } | null;
  currentMandate: {
    type: MandateType;
    constituency: string | null;
  } | null;
  /** Legacy compatibility total: published affairs across every involvement role. */
  affairsCount: number;
  relevance?: number;
}

export interface SearchResponse {
  results: SearchResult[];
  total: number;
  page: number;
  totalPages: number;
  suggestions?: string[];
}

/** Upper bound of name matches the advanced search filters and pages through. */
const NAME_MATCH_LIMIT = 500;

const RESULT_SELECT = {
  id: true,
  slug: true,
  fullName: true,
  firstName: true,
  lastName: true,
  photoUrl: true,
  currentParty: {
    select: { id: true, name: true, shortName: true, color: true },
  },
  mandates: {
    where: { isCurrent: true },
    select: { type: true, constituency: true },
    take: 1,
  },
  _count: {
    select: { affairs: { where: getPublishedAffairWhere() } },
  },
} satisfies Prisma.PoliticianSelect;

/**
 * Advanced public search: the shared name search for text queries, Prisma for the structured
 * filters. Without text, results are listed alphabetically.
 */
export async function searchPoliticians(
  filters: SearchFilters,
  page: number = 1,
  limit: number = 20
): Promise<SearchResponse> {
  const { query, partyId, mandateType, department, hasAffairs, isActive } = filters;
  const skip = (page - 1) * limit;

  const hasTextQuery = query.length >= 2;
  const whereConditions: Prisma.PoliticianWhereInput[] = [{ publicationStatus: "PUBLISHED" }];

  if (partyId) {
    whereConditions.push({ currentPartyId: partyId });
  }

  if (mandateType) {
    whereConditions.push({
      mandates: {
        some: {
          type: mandateType,
          isCurrent: true,
        },
      },
    });
  }

  if (department) {
    const deptCode = findDepartmentCode(department);
    if (deptCode) {
      whereConditions.push({
        mandates: { some: { departmentCode: deptCode, isCurrent: true } },
      });
    }
  }

  if (hasAffairs === true) {
    whereConditions.push({
      affairs: { some: getPublishedAffairWhere() },
    });
  } else if (hasAffairs === false) {
    whereConditions.push({
      affairs: { none: getPublishedAffairWhere() },
    });
  }

  if (isActive === true) {
    whereConditions.push({
      mandates: { some: { isCurrent: true } },
    });
  } else if (isActive === false) {
    whereConditions.push({
      mandates: { none: { isCurrent: true } },
    });
  }

  if (hasTextQuery) {
    return searchByName(query, whereConditions, page, limit);
  }

  const where: Prisma.PoliticianWhereInput = { AND: whereConditions };

  const [politicians, total] = await Promise.all([
    db.politician.findMany({
      where,
      select: RESULT_SELECT,
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      skip,
      take: limit,
    }),
    db.politician.count({ where }),
  ]);

  const results: SearchResult[] = politicians.map((p) => ({
    id: p.id,
    slug: p.slug,
    fullName: p.fullName,
    firstName: p.firstName,
    lastName: p.lastName,
    photoUrl: p.photoUrl,
    currentParty: p.currentParty,
    currentMandate: p.mandates[0] || null,
    affairsCount: p._count.affairs,
  }));

  return {
    results,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Text query: the shared name search ranks, the structured filters narrow, the rank survives.
 * Filters run as one id query over the ranked matches, so a page never reorders them.
 */
async function searchByName(
  query: string,
  filters: Prisma.PoliticianWhereInput[],
  page: number,
  limit: number
): Promise<SearchResponse> {
  const { ids } = await searchPoliticianIdsByName(query, { limit: NAME_MATCH_LIMIT });
  if (ids.length === 0) {
    return {
      results: [],
      total: 0,
      page,
      totalPages: 0,
      suggestions: await generateSuggestions(query),
    };
  }

  const allowed = await db.politician.findMany({
    where: { AND: [...filters, { id: { in: ids } }] },
    select: { id: true },
  });
  const allowedIds = new Set(allowed.map((p) => p.id));
  const rankedIds = ids.filter((id) => allowedIds.has(id));
  const pageIds = rankedIds.slice((page - 1) * limit, page * limit);

  let rows: Prisma.PoliticianGetPayload<{ select: typeof RESULT_SELECT }>[] = [];
  if (pageIds.length > 0) {
    rows = await db.politician.findMany({
      where: { id: { in: pageIds }, publicationStatus: "PUBLISHED" },
      select: RESULT_SELECT,
    });
  }

  return {
    results: orderByIds(rows, pageIds).map((p) => ({
      id: p.id,
      slug: p.slug,
      fullName: p.fullName,
      firstName: p.firstName,
      lastName: p.lastName,
      photoUrl: p.photoUrl,
      currentParty: p.currentParty,
      currentMandate: p.mandates[0] || null,
      affairsCount: p._count.affairs,
    })),
    total: rankedIds.length,
    page,
    totalPages: Math.ceil(rankedIds.length / limit),
  };
}

async function generateSuggestions(query: string): Promise<string[]> {
  const partialMatches = await db.politician.findMany({
    where: {
      publicationStatus: "PUBLISHED",
      OR: [
        { lastName: { startsWith: query.slice(0, 3), mode: "insensitive" } },
        { firstName: { startsWith: query.slice(0, 3), mode: "insensitive" } },
      ],
    },
    select: { fullName: true },
    take: 5,
    distinct: ["fullName"],
  });

  return partialMatches.map((p) => p.fullName);
}

/**
 * Get public search filter options (for dropdowns).
 */
export async function getSearchFilterOptions() {
  const [parties, departments, mandateTypes] = await Promise.all([
    db.$queryRaw<
      Array<{
        id: string;
        shortName: string;
        name: string;
        color: string | null;
        count: bigint;
      }>
    >`
      SELECT party.id,
             party."shortName",
             party.name,
             party.color,
             COUNT(member.id) AS count
      FROM "Party" party
      JOIN "Politician" member
        ON member."currentPartyId" = party.id
       AND member."publicationStatus" = 'PUBLISHED'
      WHERE EXISTS (
        SELECT 1
        FROM "Politician" active_member
        JOIN "Mandate" mandate
          ON mandate."politicianId" = active_member.id
        WHERE active_member."currentPartyId" = party.id
          AND active_member."publicationStatus" = 'PUBLISHED'
          AND mandate."isCurrent" = true
      )
      GROUP BY party.id, party."shortName", party.name, party.color
      ORDER BY COUNT(member.id) DESC, party.name ASC
      LIMIT 50
    `,

    db.mandate.findMany({
      where: {
        isCurrent: true,
        constituency: { not: null },
        type: "DEPUTE",
        politician: { publicationStatus: "PUBLISHED" },
      },
      select: { constituency: true },
      distinct: ["constituency"],
    }),

    db.$queryRaw<Array<{ type: MandateType; count: bigint }>>`
      SELECT m.type, COUNT(DISTINCT m."politicianId") as count
      FROM "Mandate" m
      JOIN "Politician" p ON p.id = m."politicianId"
      WHERE m."isCurrent" = true
        AND p."publicationStatus" = 'PUBLISHED'
      GROUP BY m.type
      ORDER BY count DESC
    `,
  ]);

  const uniqueDepartments = [
    ...new Set(departments.map((d) => d.constituency?.split("(")[0]!.trim()).filter(Boolean)),
  ].sort();

  return {
    parties: parties.map((p) => ({
      id: p.id,
      shortName: p.shortName,
      name: p.name,
      color: p.color,
      count: Number(p.count),
    })),
    departments: uniqueDepartments,
    mandateTypes: mandateTypes.map((m) => ({
      type: m.type,
      count: Number(m.count),
    })),
  };
}
