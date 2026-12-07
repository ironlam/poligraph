import { cacheTag, cacheLife } from "next/cache";
import { db } from "@/lib/db";
import {
  getCategoriesForSuper,
  CATEGORY_TO_SUPER,
  AFFAIR_SUPER_CATEGORY_LABELS,
  type AffairSuperCategory,
} from "@/config/labels";
import {
  getCertaintyLevel,
  CERTAINTY_LABELS,
  getStatusesForCertainty,
  type CertaintyLevel,
} from "@/config/certainty";
import type { AffairStatus, AffairCategory, AffairSeverity, Involvement } from "@/types";
import {
  AffairStatus as AffairStatusEnum,
  AffairCategory as AffairCategoryEnum,
} from "@/generated/prisma";
import { pickEnumValue } from "@/lib/data/enum-guards";
import { PUBLIC_PARTY_WHERE, PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import {
  VICTIM_LISTING_INVOLVEMENTS,
  DEFAULT_LISTING_INVOLVEMENTS,
  getAdverseAffairWhere,
  getDocumentaryAffairWhere,
  getPublishedAffairWhere,
} from "@/lib/affairs/public-filters";
import { affairIdsMatching, affairCaseIdsMatching } from "@/lib/search/scopes/affairs";
import { orderByIds, searchPoliticianIdsByName } from "@/lib/search/politician-name";
import { LISTING_ID_CAP, parseSearchQuery } from "@/lib/search/engine";
import { getPublicAffairCases } from "@/lib/data/affair-case";
import { getCaseMemberSituation } from "@/lib/affairs/case-member-situation";

export async function getPartiesWithAffairs() {
  "use cache";
  cacheTag("affairs", "parties");
  cacheLife("synced");

  const publicAffairWhere = {
    ...getPublishedAffairWhere(),
    politician: PUBLIC_POLITICIAN_WHERE,
  };
  const parties = await db.party.findMany({
    where: {
      ...PUBLIC_PARTY_WHERE,
      affairsAtTime: {
        some: publicAffairWhere,
      },
      slug: { not: null },
    },
    select: {
      slug: true,
      shortName: true,
      name: true,
      color: true,
      _count: {
        select: { affairsAtTime: { where: publicAffairWhere } },
      },
    },
    orderBy: { shortName: "asc" },
  });

  return parties;
}

export async function getPublicPartyMetadataBySlug(slug: string) {
  return db.party.findFirst({
    where: { slug, ...PUBLIC_PARTY_WHERE },
    select: { name: true, shortName: true },
  });
}

export async function getPublicAffairPersonMetadata(slug: string) {
  return db.politician.findFirst({
    where: { slug, ...PUBLIC_POLITICIAN_WHERE },
    select: { fullName: true },
  });
}

interface AffairFilterOpts {
  search?: string;
  /** Ids matched by the shared search engine, resolved by `withSearchIds` before building. */
  searchIds?: string[] | null;
  status?: string;
  superCategory?: AffairSuperCategory;
  category?: string;
  severity?: AffairSeverity;
  involvements: Involvement[];
  partySlug?: string;
  certainty?: CertaintyLevel;
  politicianSlug?: string;
}

/** Resolves the free-text part through the shared search engine (lib/search/scopes). */
async function withSearchIds<T extends AffairFilterOpts>(opts: T): Promise<T> {
  if (!opts.search) return opts;
  return { ...opts, searchIds: await affairIdsMatching(opts.search) };
}

// Single source of truth for the listing WHERE clause, shared by the paginated
// query and the neighbour query so "affaire précédente / suivante" matches the
// exact perimeter the reader was browsing.
function buildAffairWhere(opts: AffairFilterOpts) {
  const { search, status, superCategory, category, severity, involvements, partySlug, certainty } =
    opts;

  // Build category filter based on super-category or specific category
  // Whitelist guard: `category` and `status` arrive raw from the query string.
  const safeCategory = pickEnumValue(category, AffairCategoryEnum);
  let categoryFilter: AffairCategory[] | undefined;
  if (safeCategory) {
    categoryFilter = [safeCategory];
  } else if (superCategory) {
    categoryFilter = getCategoriesForSuper(superCategory);
  }

  // In victim mode, restrict to violence-related categories
  if (involvements.includes("VICTIM")) {
    categoryFilter = categoryFilter
      ? categoryFilter.filter((c) => VIOLENCE_CATEGORIES.includes(c))
      : VIOLENCE_CATEGORIES;
  }

  // Build status filter: certainty takes precedence over individual status
  let statusFilter: { status: AffairStatus } | { status: { in: AffairStatus[] } } | undefined;
  if (certainty) {
    statusFilter = { status: { in: getStatusesForCertainty(certainty) } };
  } else {
    const safeStatus = pickEnumValue(status, AffairStatusEnum);
    if (safeStatus) statusFilter = { status: safeStatus };
  }

  return {
    ...getDocumentaryAffairWhere(involvements),
    ...statusFilter,
    ...(categoryFilter && { category: { in: categoryFilter } }),
    ...(severity && { severity }),
    ...(partySlug && { partyAtTime: { slug: partySlug, ...PUBLIC_PARTY_WHERE } }),
    ...(search && {
      OR: [
        // Title or person's name through the shared engine (accents, word order, typos).
        ...(opts.searchIds ? [{ id: { in: opts.searchIds } }] : []),
        { description: { contains: search, mode: "insensitive" as const } },
      ],
    }),
    politician: {
      ...PUBLIC_POLITICIAN_WHERE,
      ...(opts.politicianSlug && { slug: opts.politicianSlug }),
    },
  };
}

/** Bounded autocomplete, with exactly the listing's filters and publication boundary. */
export async function searchAffairSuggestions(search: string, filters: Record<string, string>) {
  if (!parseSearchQuery(search, "text")) return { people: [], affairs: [], dossiers: [] };
  const [ids, caseIds, publicCases] = await Promise.all([
    affairIdsMatching(search),
    affairCaseIdsMatching(search),
    getPublicAffairCases(),
  ]);
  const involvements: Involvement[] = [
    ...(filters.mode === "victime" ? VICTIM_LISTING_INVOLVEMENTS : DEFAULT_LISTING_INVOLVEMENTS),
  ];
  const where = {
    ...buildAffairWhere({
      involvements,
      status: filters.status,
      category: filters.category,
      partySlug: filters.parti,
      politicianSlug: filters.personne,
      superCategory: Object.hasOwn(AFFAIR_SUPER_CATEGORY_LABELS, filters.supercat ?? "")
        ? (filters.supercat as AffairSuperCategory)
        : undefined,
      certainty: Object.hasOwn(CERTAINTY_LABELS, filters.certainty ?? "")
        ? (filters.certainty as CertaintyLevel)
        : undefined,
    }),
    // Keep the publication and role boundary explicit alongside the listing facets.
    ...getDocumentaryAffairWhere(involvements),
  };
  const matching = { ...where, id: { in: ids ?? [] } };
  const [people, affairs, dossiers] = await Promise.all([
    db.affair
      .findMany({
        where,
        select: { politicianId: true },
        distinct: ["politicianId"],
        take: LISTING_ID_CAP,
      })
      .then(async (eligible) => {
        const { ids: peopleIds } = await searchPoliticianIdsByName(search, {
          limit: 3,
          candidateIds: eligible.map((a) => a.politicianId),
        });
        if (!peopleIds.length) return [];
        const rows = await db.politician.findMany({
          where: { ...PUBLIC_POLITICIAN_WHERE, id: { in: peopleIds } },
          select: { id: true, fullName: true, slug: true },
        });
        return orderByIds(rows, peopleIds).map(({ fullName, slug }) => ({ fullName, slug }));
      }),
    db.affair.findMany({
      where: matching,
      select: {
        slug: true,
        title: true,
        status: true,
        involvement: true,
        jurisdictionOrder: true,
        politician: { select: { fullName: true, civility: true, deathDate: true } },
      },
      orderBy: [{ verdictDate: { sort: "desc", nulls: "last" } }, { id: "asc" }],
      take: 4,
    }),
    db.affairCase.findMany({
      where: {
        // The cached directory admits only dossiers with at least two public fiches.
        slug: { in: publicCases.map((c) => c.slug) },
        affairs: { some: where },
        OR: [{ id: { in: caseIds ?? [] } }, { affairs: { some: matching } }],
      },
      select: { slug: true, title: true },
      orderBy: [{ title: "asc" }, { id: "asc" }],
      take: 3,
    }),
  ]);
  return {
    people,
    affairs: affairs.map((a) => ({
      slug: a.slug,
      title: a.title,
      fullName: a.politician.fullName,
      situation: getCaseMemberSituation(a),
    })),
    dossiers,
  };
}

// Tier 1: Core query — accepts free-text search (never cached directly)
async function queryAffairs(
  search?: string,
  status?: string,
  superCategory?: AffairSuperCategory,
  category?: string,
  severity?: AffairSeverity,
  page = 1,
  involvements: Involvement[] = ["DIRECT"],
  partySlug?: string,
  sort?: string,
  certainty?: CertaintyLevel,
  politicianSlug?: string
) {
  const limit = 20;
  const skip = (page - 1) * limit;

  const where = buildAffairWhere(
    await withSearchIds({
      search,
      status,
      superCategory,
      category,
      severity,
      involvements,
      partySlug,
      certainty,
      politicianSlug,
    })
  );

  const orderBy = buildOrderBy(sort);

  const [affairs, total] = await Promise.all([
    db.affair.findMany({
      where,
      include: {
        politician: {
          select: { id: true, fullName: true, slug: true, currentParty: true },
        },
        partyAtTime: {
          select: {
            id: true,
            slug: true,
            shortName: true,
            name: true,
            color: true,
            _count: { select: { politicians: { where: PUBLIC_POLITICIAN_WHERE } } },
          },
        },
        sources: { select: { id: true }, take: 1 },
        _count: { select: { sources: true } },
      },
      orderBy,
      skip,
      take: limit,
    }),
    db.affair.count({ where }),
  ]);

  return {
    affairs: affairs.map((a) => {
      const partyAtTime =
        a.partyAtTime && a.partyAtTime._count.politicians > 0
          ? {
              id: a.partyAtTime.id,
              slug: a.partyAtTime.slug,
              shortName: a.partyAtTime.shortName,
              name: a.partyAtTime.name,
              color: a.partyAtTime.color,
            }
          : null;
      return {
        ...a,
        partyAtTime,
        fineAmount: a.fineAmount ? Number(a.fineAmount) : null,
      };
    }),
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

function buildOrderBy(sort?: string) {
  switch (sort) {
    case "date-desc":
      return [
        { verdictDate: { sort: "desc" as const, nulls: "last" as const } },
        { startDate: { sort: "desc" as const, nulls: "last" as const } },
        { createdAt: "desc" as const },
      ];
    case "date-asc":
      return [
        { verdictDate: { sort: "asc" as const, nulls: "last" as const } },
        { startDate: { sort: "asc" as const, nulls: "last" as const } },
        { createdAt: "asc" as const },
      ];
    case "name-asc":
      return [{ politician: { lastName: "asc" as const } }, { createdAt: "desc" as const }];
    case "name-desc":
      return [{ politician: { lastName: "desc" as const } }, { createdAt: "desc" as const }];
    case "certainty":
      // Severity correlates with certainty: CRITIQUE affairs (probity) tend to have
      // definitive condemnations, SIGNIFICATIF tend to be ongoing/minor.
      // Perfect certainty sort would need raw SQL CASE; severity ASC is a practical proxy.
      return [
        { severity: "asc" as const },
        { verdictDate: { sort: "desc" as const, nulls: "last" as const } },
        { startDate: { sort: "desc" as const, nulls: "last" as const } },
        { createdAt: "desc" as const },
      ];
    default:
      return [
        { verdictDate: { sort: "desc" as const, nulls: "last" as const } },
        { startDate: { sort: "desc" as const, nulls: "last" as const } },
        { createdAt: "desc" as const },
      ];
  }
}

// Tier 2: Cached path — bounded params only (no free-text search)
export async function getAffairsFiltered(
  status?: string,
  superCategory?: AffairSuperCategory,
  category?: string,
  severity?: AffairSeverity,
  page = 1,
  involvements: Involvement[] = ["DIRECT"],
  partySlug?: string,
  sort?: string,
  certainty?: CertaintyLevel,
  politicianSlug?: string
) {
  "use cache";
  cacheTag("affairs");
  cacheLife("synced");
  return queryAffairs(
    undefined,
    status,
    superCategory,
    category,
    severity,
    page,
    involvements,
    partySlug,
    sort,
    certainty,
    politicianSlug
  );
}

// Tier 3: Uncached path — free-text search
export async function searchAffairs(
  search: string,
  status?: string,
  superCategory?: AffairSuperCategory,
  category?: string,
  severity?: AffairSeverity,
  page = 1,
  involvements: Involvement[] = ["DIRECT"],
  partySlug?: string,
  sort?: string,
  certainty?: CertaintyLevel,
  politicianSlug?: string
) {
  return queryAffairs(
    search,
    status,
    superCategory,
    category,
    severity,
    page,
    involvements,
    partySlug,
    sort,
    certainty,
    politicianSlug
  );
}

// Router — decides cached vs uncached
export async function getAffairs(
  search?: string,
  status?: string,
  superCategory?: AffairSuperCategory,
  category?: string,
  severity?: AffairSeverity,
  page = 1,
  involvements: Involvement[] = ["DIRECT"],
  partySlug?: string,
  sort?: string,
  certainty?: CertaintyLevel,
  politicianSlug?: string
) {
  if (search) {
    return searchAffairs(
      search,
      status,
      superCategory,
      category,
      severity,
      page,
      involvements,
      partySlug,
      sort,
      certainty,
      politicianSlug
    );
  }
  return getAffairsFiltered(
    status,
    superCategory,
    category,
    severity,
    page,
    involvements,
    partySlug,
    sort,
    certainty,
    politicianSlug
  );
}

/**
 * Ordered slug+title list for a filter perimeter, no pagination, used by the
 * neighbour API to resolve prev/next. Bounded (the full published set is small)
 * and select-only, so an unpaginated scan is cheap. Same WHERE + ORDER BY as the
 * listing, so the order matches what the reader was browsing.
 */
export async function getAffairNeighborsList(
  opts: AffairFilterOpts & { sort?: string }
): Promise<Array<{ slug: string; title: string }>> {
  const where = buildAffairWhere(await withSearchIds(opts));
  const orderBy = buildOrderBy(opts.sort);
  const rows = await db.affair.findMany({ where, orderBy, select: { slug: true, title: true } });
  return rows.flatMap((r) => (r.slug ? [{ slug: r.slug, title: r.title }] : []));
}

/**
 * Family facet counts over the perimeter of the listed cards (same WHERE base as the listing and
 * getCertaintyFacetCounts), so a family option, the page total and the result count share a unit.
 */
export async function getSuperCategoryCounts(involvements: readonly Involvement[]) {
  "use cache";
  cacheTag("affairs");
  cacheLife("synced");

  const categoryCounts = await db.affair.groupBy({
    by: ["category"],
    where: {
      ...getDocumentaryAffairWhere(involvements),
      ...(involvements.includes("VICTIM") && { category: { in: VIOLENCE_CATEGORIES } }),
      politician: PUBLIC_POLITICIAN_WHERE,
    },
    _count: { category: true },
  });

  // Aggregate by super-category
  const superCounts: Record<string, number> = {
    PROBITE: 0,
    FINANCES: 0,
    PERSONNES: 0,
    EXPRESSION: 0,
    AUTRE: 0,
  };

  for (const { category, _count } of categoryCounts) {
    const superCat = CATEGORY_TO_SUPER[category as AffairCategory];
    if (superCat) {
      superCounts[superCat]! += _count.category;
    }
  }

  return superCounts;
}

const EMPTY_CERTAINTY_COUNTS: Record<CertaintyLevel, number> = {
  ETABLI: 0,
  PRONONCE: 0,
  EN_COURS: 0,
  CLOS_SANS_CHARGE: 0,
  CLOS_FAVORABLE: 0,
};

/**
 * Comptes des options du filtre par stade du listing /affaires : même périmètre que les
 * cartes (implications du mode, catégories de violences en mode victime), groupées par le
 * stade de la procédure. Ce n'est pas un compte à charge : une carte de témoin y figure.
 */
export async function getCertaintyFacetCounts(
  involvements: readonly Involvement[]
): Promise<Record<CertaintyLevel, number>> {
  "use cache";
  cacheTag("affairs");
  cacheLife("synced");

  const statusCounts = await db.affair.groupBy({
    by: ["status"],
    _count: true,
    where: {
      ...getDocumentaryAffairWhere(involvements),
      ...(involvements.includes("VICTIM") && { category: { in: VIOLENCE_CATEGORIES } }),
      politician: PUBLIC_POLITICIAN_WHERE,
    },
  });

  const counts = { ...EMPTY_CERTAINTY_COUNTS };
  for (const row of statusCounts) {
    counts[getCertaintyLevel(row.status)] += row._count;
  }
  return counts;
}

/** Comptes par stade des seules affaires à charge (DIRECT, pénal, validées par un juge). */
export async function getAdverseCertaintyCounts(): Promise<Record<CertaintyLevel, number>> {
  "use cache";
  cacheTag("affairs");
  cacheLife("synced");

  const statusCounts = await db.affair.groupBy({
    by: ["status"],
    _count: true,
    where: { ...getAdverseAffairWhere(), politician: PUBLIC_POLITICIAN_WHERE },
  });

  const counts = { ...EMPTY_CERTAINTY_COUNTS };
  for (const row of statusCounts) {
    const level = getCertaintyLevel(row.status);
    counts[level] += row._count;
  }
  return counts;
}

const TERMINAL_STATUSES: AffairStatus[] = [
  "RELAXE",
  "ACQUITTEMENT",
  "NON_LIEU",
  "PRESCRIPTION",
  "CLASSEMENT_SANS_SUITE",
  "CONDAMNATION_DEFINITIVE",
  "INSTRUCTION_CLOTUREE_SANS_MISE_EN_EXAMEN",
];

const VIOLENCE_CATEGORIES: AffairCategory[] = [
  "MENACE",
  "VIOLENCE",
  "HARCELEMENT_MORAL",
  "HARCELEMENT_SEXUEL",
  "AGRESSION_SEXUELLE",
];

export async function getVictimStats() {
  "use cache";
  cacheTag("affairs");
  cacheLife("synced");

  const victimWhere = {
    ...getDocumentaryAffairWhere(VICTIM_LISTING_INVOLVEMENTS),
    politician: PUBLIC_POLITICIAN_WHERE,
    category: { in: VIOLENCE_CATEGORIES },
  };

  const [totalAffairs, politicianIds, ongoingProcedures] = await Promise.all([
    db.affair.count({ where: victimWhere }),
    db.affair.findMany({
      where: victimWhere,
      select: { politicianId: true },
      distinct: ["politicianId"],
    }),
    db.affair.count({
      where: {
        ...victimWhere,
        status: { notIn: TERMINAL_STATUSES },
      },
    }),
  ]);

  return {
    totalAffairs,
    totalPoliticians: politicianIds.length,
    ongoingProcedures,
  };
}
