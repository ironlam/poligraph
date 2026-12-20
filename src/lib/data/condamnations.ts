import { cacheTag, cacheLife } from "next/cache";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import type { MandateType, AffairStatus } from "@/generated/prisma";
import type { CondamnationSort } from "@/lib/affairs/condamnation-list";
import {
  PUBLIC_PARTY_WHERE,
  getPublicPartySqlWhere,
  PUBLIC_POLITICIAN_PUBLICATION_STATUS,
  PUBLIC_POLITICIAN_WHERE,
} from "@/lib/api/public-contract";
import {
  ADVERSE_INVOLVEMENTS,
  getAdverseInvolvementSql,
  getDocumentaryAffairWhere,
  getPublishedAffairSqlWhere,
  ADVERSE_JURISDICTION_ORDER,
} from "@/lib/affairs/public-filters";

export const MANDAT_BUCKETS: Record<string, MandateType[]> = {
  depute: ["DEPUTE", "DEPUTE_EUROPEEN"],
  senateur: ["SENATEUR"],
  gouvernement: [
    "PRESIDENT_REPUBLIQUE",
    "PREMIER_MINISTRE",
    "MINISTRE",
    "SECRETAIRE_ETAT",
    "MINISTRE_DELEGUE",
  ],
  locaux: [
    "MAIRE",
    "ADJOINT_MAIRE",
    "PRESIDENT_REGION",
    "PRESIDENT_DEPARTEMENT",
    "CONSEILLER_REGIONAL",
    "CONSEILLER_DEPARTEMENTAL",
    "CONSEILLER_MUNICIPAL",
  ],
};

export type MandatBucket = keyof typeof MANDAT_BUCKETS;

export const CERTAINTY_STATUS: Record<"etabli" | "prononcee" | "tous", AffairStatus[] | "all"> = {
  etabli: ["CONDAMNATION_DEFINITIVE"],
  // APPEL_EN_COURS is included because Poligraph convention is: appeal filed
  // AFTER first-instance conviction. Marginal "acquittal + prosecution appeal"
  // cases are rare and remain visible in the `sentence` field.
  prononcee: [
    "CONDAMNATION_PREMIERE_INSTANCE",
    "APPEL_EN_COURS",
    "CONDAMNATION_EN_APPEL",
    "POURVOI_EN_CASSATION",
  ],
  tous: "all",
};

export type CertaintyKey = keyof typeof CERTAINTY_STATUS;

export interface CondamnationsFilters {
  mandat?: MandatBucket;
  certainty?: CertaintyKey;
  partiSlug?: string;
  page?: number;
  sort?: CondamnationSort;
}

const PAGE_SIZE = 30;

/**
 * What makes a published affair of the person concerned "a conviction listed on
 * /affaires/condamnations". The list, its totals and the totals quoted in the metadata and on the
 * share image all read it, so they cannot disagree. Each query spreads
 * getDocumentaryAffairWhere(ADVERSE_INVOLVEMENTS) next to it: the attribution guard reads that
 * predicate where the query is written.
 */
function condamnationsScope(
  filters: Pick<CondamnationsFilters, "mandat" | "certainty" | "partiSlug">
): Prisma.AffairWhereInput {
  const { mandat, certainty = "tous", partiSlug } = filters;
  const mandateTypes = mandat ? MANDAT_BUCKETS[mandat] : undefined;
  const statuses = CERTAINTY_STATUS[certainty];

  return {
    // Le hub liste des condamnations pénales. Une sanction de la chambre du
    // contentieux de la Cour des comptes y figurerait comme une condamnation
    // ordinaire et gonflerait les taux par parti calculés plus bas.
    jurisdictionOrder: ADVERSE_JURISDICTION_ORDER,
    ...(statuses !== "all" && { status: { in: statuses } }),
    ...(partiSlug && {
      OR: [
        { partyAtTime: { slug: partiSlug, ...PUBLIC_PARTY_WHERE } },
        { politician: { currentParty: { slug: partiSlug, ...PUBLIC_PARTY_WHERE } } },
      ],
    }),
    politician: {
      ...(mandateTypes && { mandates: { some: { type: { in: mandateTypes } } } }),
      ...PUBLIC_POLITICIAN_WHERE,
    },
  };
}

export async function getCondamnations(filters: CondamnationsFilters) {
  "use cache";
  cacheTag("affairs");
  cacheLife("synced");

  const { mandat, certainty = "tous", partiSlug, page = 1, sort = "date" } = filters;

  const mandateTypes = mandat ? MANDAT_BUCKETS[mandat] : undefined;
  const statuses = CERTAINTY_STATUS[certainty];
  const where: Prisma.AffairWhereInput = {
    // Seule la personne mise en cause (DIRECT) est condamnée : un témoin n'y figure pas.
    ...getDocumentaryAffairWhere(ADVERSE_INVOLVEMENTS),
    ...condamnationsScope({ mandat, certainty, partiSlug }),
  };

  // Only identifiers cross this first query; the card query stays bounded to PAGE_SIZE.
  const totalPromise = db.affair.count({ where });
  // A party filter also keeps the convictions of people who joined the party after the facts.
  // Their share is counted so the page can say it next to the total (no query without a filter).
  let otherPartyAtTimePromise: Promise<number> = Promise.resolve(0);
  if (partiSlug) {
    otherPartyAtTimePromise = db.affair.count({
      where: {
        AND: [where, { partyAtTime: { slug: { not: partiSlug }, ...PUBLIC_PARTY_WHERE } }],
      },
    });
  }
  const rankedIds =
    sort === "recent"
      ? await db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT a.id
    FROM "Affair" a
    JOIN "Politician" person ON person.id = a."politicianId"
    WHERE ${getPublishedAffairSqlWhere()}
      AND ${getAdverseInvolvementSql()}
      AND a."jurisdictionOrder" = ${ADVERSE_JURISDICTION_ORDER}::"JurisdictionOrder"
      AND person."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS}
      ${statuses !== "all" ? Prisma.sql`AND a.status = ANY(${statuses}::"AffairStatus"[])` : Prisma.empty}
      ${
        mandateTypes
          ? Prisma.sql`AND EXISTS (
        SELECT 1 FROM "Mandate" m WHERE m."politicianId" = person.id
          AND m.type = ANY(${mandateTypes}::"MandateType"[])
      )`
          : Prisma.empty
      }
      ${
        partiSlug
          ? Prisma.sql`AND EXISTS (
        SELECT 1 FROM "Party" p
        WHERE p.slug = ${partiSlug}
          AND (p.id = a."partyAtTimeId" OR p.id = person."currentPartyId")
          AND ${getPublicPartySqlWhere()}
      )`
          : Prisma.empty
      }
    ORDER BY EXTRACT(YEAR FROM a."verdictDate") DESC NULLS LAST,
      a.severity ASC, a."verdictDate" DESC NULLS LAST, a.id ASC
    LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}
  `)
      : null;

  const [rows, total, otherPartyAtTimeTotal] = await Promise.all([
    db.affair.findMany({
      // Keep the ORM public boundary as well, including during concurrent moderation.
      where: rankedIds ? { ...where, id: { in: rankedIds.map((row) => row.id) } } : where,
      include: {
        politician: {
          include: {
            currentParty: {
              select: {
                id: true,
                slug: true,
                shortName: true,
                name: true,
                publicId: true,
                foundedDate: true,
              },
            },
          },
        },
        partyAtTime: {
          select: {
            id: true,
            slug: true,
            shortName: true,
            name: true,
            publicId: true,
            foundedDate: true,
            _count: { select: { politicians: { where: PUBLIC_POLITICIAN_WHERE } } },
          },
        },
        sources: { select: { id: true } },
      },
      orderBy: orderByForSort(sort),
      skip: rankedIds ? 0 : (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    totalPromise,
    otherPartyAtTimePromise,
  ]);
  const ranks = new Map(rankedIds?.map((row, index) => [row.id, index]));
  const affairs = rankedIds ? rows.sort((a, b) => ranks.get(a.id)! - ranks.get(b.id)!) : rows;

  return {
    affairs: affairs.map((a) => {
      const partyAtTime =
        a.partyAtTime && a.partyAtTime._count.politicians > 0
          ? {
              id: a.partyAtTime.id,
              slug: a.partyAtTime.slug,
              shortName: a.partyAtTime.shortName,
              name: a.partyAtTime.name,
              publicId: a.partyAtTime.publicId,
              foundedDate: a.partyAtTime.foundedDate,
            }
          : null;
      return {
        ...a,
        partyAtTime,
        fineAmount: a.fineAmount !== null ? Number(a.fineAmount) : null,
      };
    }),
    total,
    /** Among `total`, convictions recorded under another party at the time of the facts. */
    otherPartyAtTimeTotal,
    totalPages: Math.ceil(total / PAGE_SIZE) || 1,
    page,
  };
}

function orderByForSort(sort: CondamnationSort): Prisma.AffairOrderByWithRelationInput[] {
  switch (sort) {
    case "nom":
      return [
        { politician: { lastName: "asc" } },
        { politician: { firstName: "asc" } },
        { id: "asc" },
      ];
    case "severity":
      return [{ severity: "asc" }, { verdictDate: { sort: "desc", nulls: "last" } }, { id: "asc" }];
    case "date":
    default:
      return [{ verdictDate: { sort: "desc", nulls: "last" } }, { id: "asc" }];
  }
}

/**
 * Totals quoted in the metadata and on the share image of the convictions page. They are the
 * totals of the two groups of the list, counted with the same filter. Read on each render, not
 * cached.
 */
export async function getConvictionTotals(
  filters: Pick<CondamnationsFilters, "mandat"> = {}
): Promise<{ totalDef: number; totalPro: number }> {
  const definitive: Prisma.AffairWhereInput = {
    ...getDocumentaryAffairWhere(ADVERSE_INVOLVEMENTS),
    ...condamnationsScope({ ...filters, certainty: "etabli" }),
  };
  const nonDefinitive: Prisma.AffairWhereInput = {
    ...getDocumentaryAffairWhere(ADVERSE_INVOLVEMENTS),
    ...condamnationsScope({ ...filters, certainty: "prononcee" }),
  };
  const [totalDef, totalPro] = await Promise.all([
    db.affair.count({ where: definitive }),
    db.affair.count({ where: nonDefinitive }),
  ]);
  return { totalDef, totalPro };
}

export interface CondamnationsPartyStats {
  partyId: string;
  partySlug: string;
  partyShortName: string;
  partyName: string;
  nSuivis: number;
  nCondamnesDefinitifs: number;
  nCondamnesPrononces: number;
  tauxDefinitif: number;
}

export async function getCondamnationsStatsByParty(
  mandat?: MandatBucket
): Promise<CondamnationsPartyStats[]> {
  "use cache";
  cacheTag("affairs");

  const mandateTypes = mandat ? MANDAT_BUCKETS[mandat] : undefined;

  const rows = await db.$queryRaw<
    Array<{
      partyId: string;
      partySlug: string;
      partyShortName: string;
      partyName: string;
      nSuivis: bigint;
      nCondamnesDefinitifs: bigint;
      nCondamnesPrononces: bigint;
    }>
  >(Prisma.sql`
    SELECT
      pt.id AS "partyId",
      pt.slug AS "partySlug",
      pt."shortName" AS "partyShortName",
      pt.name AS "partyName",
      COUNT(DISTINCT p.id) AS "nSuivis",
      COUNT(DISTINCT CASE WHEN a.status = 'CONDAMNATION_DEFINITIVE' THEN a."politicianId" END) AS "nCondamnesDefinitifs",
      COUNT(DISTINCT CASE WHEN a.status IN ('CONDAMNATION_PREMIERE_INSTANCE','APPEL_EN_COURS','CONDAMNATION_EN_APPEL') THEN a."politicianId" END) AS "nCondamnesPrononces"
    FROM "Politician" p
    JOIN "Party" pt ON pt.id = p."currentPartyId"
    LEFT JOIN "Affair" a ON a."politicianId" = p.id
      AND ${getPublishedAffairSqlWhere()}
      AND ${getAdverseInvolvementSql()}
      AND a."jurisdictionOrder" = ${ADVERSE_JURISDICTION_ORDER}::"JurisdictionOrder"
    WHERE p."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS}
    ${
      mandateTypes
        ? Prisma.sql`AND EXISTS (SELECT 1 FROM "Mandate" m WHERE m."politicianId" = p.id AND m.type = ANY(${mandateTypes}::"MandateType"[]))`
        : Prisma.empty
    }
    GROUP BY pt.id, pt.slug, pt."shortName", pt.name
    HAVING COUNT(DISTINCT p.id) >= 3
        OR COUNT(DISTINCT CASE WHEN a.status = 'CONDAMNATION_DEFINITIVE' THEN a."politicianId" END) >= 1
    ORDER BY "nSuivis" DESC, "nCondamnesDefinitifs" DESC, pt.name ASC
  `);

  return rows.map((r) => ({
    partyId: r.partyId,
    partySlug: r.partySlug,
    partyShortName: r.partyShortName,
    partyName: r.partyName,
    nSuivis: Number(r.nSuivis),
    nCondamnesDefinitifs: Number(r.nCondamnesDefinitifs),
    nCondamnesPrononces: Number(r.nCondamnesPrononces),
    tauxDefinitif: Number(r.nSuivis) > 0 ? Number(r.nCondamnesDefinitifs) / Number(r.nSuivis) : 0,
  }));
}
