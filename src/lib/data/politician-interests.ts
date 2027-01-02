import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import { isMissingTableError } from "@/lib/data/commune-population";
import { organizationDisplayName } from "@/lib/interests/hatvp-registry";
import { anAmendmentUrl } from "@/lib/votes/amendment-text";
import type { ProfileCitedOrganization, ProfileDeport, ProfileInterests } from "@/types/interests";

/**
 * Uncached reads behind the « Intérêts déclarés » block of a profile, for the profile document
 * builder (no `"use cache"`: the document is the cache).
 *
 * Bounds, measured on 2027-01-01: the Sénat register holds 21 déports since 2020 and the AN one a
 * few hundred since 2019, so no person comes near `MAX_PROFILE_DEPORTS`. Organisations cited in a
 * single deputy's amendments stay in the tens: the list is cut at `MAX_PROFILE_CITED_ORGANIZATIONS`
 * and the rest counted.
 */
export const MAX_PROFILE_DEPORTS = 30;
export const MAX_PROFILE_CITED_ORGANIZATIONS = 10;
export const MAX_DOSSIERS_PER_CITED_ORGANIZATION = 3;
/** Source amendments linked per organisation, so each claim can be checked on the AN site. */
export const MAX_AMENDMENTS_PER_CITED_ORGANIZATION = 3;

async function readDeports(politicianId: string): Promise<ProfileDeport[]> {
  const rows = await db.parliamentaryDeport.findMany({
    where: { politicianId, goneAt: null },
    orderBy: [{ declaredOn: "desc" }, { target: "asc" }],
    take: MAX_PROFILE_DEPORTS,
    select: {
      chamber: true,
      declaredOn: true,
      target: true,
      scope: true,
      reading: true,
      instance: true,
      sourceUrl: true,
    },
  });
  return rows.map((r) => ({ ...r, declaredOn: r.declaredOn.toISOString().slice(0, 10) }));
}

type CitedRow = {
  id: string;
  name: string;
  category: string | null;
  amendments: number;
  total: number;
};
type DossierRow = { organizationId: string; slug: string; title: string };
type AmendmentRow = {
  organizationId: string;
  externalId: string;
  number: string;
  legislature: number;
};

async function readCitedOrganizations(
  politicianId: string
): Promise<{ list: ProfileCitedOrganization[]; more: number }> {
  // Only the author of the amendment (the AN "auteur", first signatory), matched by AN identifier,
  // and only through a dictionary entry a reviewer accepted.
  const authored = Prisma.sql`
    SELECT a."id", a."dossierId", c."aliasId", a."externalId", a."number", a."legislature"
    FROM "AmendmentOrganizationCitation" c
    JOIN "Amendment" a ON a."id" = c."amendmentId"
    JOIN "OrganizationAlias" al ON al."id" = c."aliasId" AND al."status" = 'ACCEPTED'
    WHERE a."authorActeurRef" IN (
      SELECT e."externalId" FROM "ExternalId" e
      WHERE e."politicianId" = ${politicianId} AND e."source" = 'ASSEMBLEE_NATIONALE'
    )`;
  const rows = await db.$queryRaw<CitedRow[]>(Prisma.sql`
    WITH authored AS (${authored})
    SELECT o."id", o."name", o."hatvpCategory" AS "category",
           count(DISTINCT au."id")::int AS "amendments",
           (count(*) OVER ())::int AS "total"
    FROM authored au
    JOIN "_OrganizationToOrganizationAlias" oa ON oa."B" = au."aliasId"
    JOIN "Organization" o ON o."id" = oa."A"
    GROUP BY o."id", o."name", o."hatvpCategory"
    ORDER BY "amendments" DESC, o."name" ASC
    LIMIT ${MAX_PROFILE_CITED_ORGANIZATIONS}
  `);
  if (rows.length === 0) return { list: [], more: 0 };

  const ids = rows.map((r) => r.id);
  const dossiers = await db.$queryRaw<DossierRow[]>(Prisma.sql`
    WITH authored AS (${authored}),
    ranked AS (
      SELECT oa."A" AS "organizationId", d."slug", COALESCE(d."shortTitle", d."title") AS "title",
             row_number() OVER (
               PARTITION BY oa."A" ORDER BY max(d."filingDate") DESC NULLS LAST, d."slug"
             ) AS rn
      FROM authored au
      JOIN "_OrganizationToOrganizationAlias" oa ON oa."B" = au."aliasId"
      JOIN "LegislativeDossier" d ON d."id" = au."dossierId"
      WHERE oa."A" IN (${Prisma.join(ids)}) AND d."slug" IS NOT NULL
      GROUP BY oa."A", d."id", d."slug", d."shortTitle", d."title"
    )
    SELECT "organizationId", "slug", "title" FROM ranked
    WHERE rn <= ${MAX_DOSSIERS_PER_CITED_ORGANIZATION}
    ORDER BY "organizationId", rn
  `);
  const amendments = await db.$queryRaw<AmendmentRow[]>(Prisma.sql`
    WITH authored AS (${authored}),
    ranked AS (
      SELECT oa."A" AS "organizationId", au."externalId", au."number", au."legislature",
             row_number() OVER (PARTITION BY oa."A" ORDER BY au."externalId" DESC) AS rn
      FROM authored au
      JOIN "_OrganizationToOrganizationAlias" oa ON oa."B" = au."aliasId"
      WHERE oa."A" IN (${Prisma.join(ids)})
    )
    SELECT "organizationId", "externalId", "number", "legislature" FROM ranked
    WHERE rn <= ${MAX_AMENDMENTS_PER_CITED_ORGANIZATION}
    ORDER BY "organizationId", rn
  `);
  const sourcesByOrganization = new Map<string, { number: string; url: string }[]>();
  for (const a of amendments) {
    const url = anAmendmentUrl(a.legislature, a.externalId);
    if (!url) continue;
    const list = sourcesByOrganization.get(a.organizationId) ?? [];
    list.push({ number: a.number, url });
    sourcesByOrganization.set(a.organizationId, list);
  }
  const byOrganization = new Map<string, { slug: string; title: string }[]>();
  for (const d of dossiers) {
    const list = byOrganization.get(d.organizationId) ?? [];
    list.push({ slug: d.slug, title: d.title });
    byOrganization.set(d.organizationId, list);
  }
  return {
    list: rows.map((r) => ({
      name: organizationDisplayName(r.name, r.category),
      amendmentsCount: r.amendments,
      dossiers: byOrganization.get(r.id) ?? [],
      amendments: sourcesByOrganization.get(r.id) ?? [],
    })),
    more: Math.max(0, (rows[0]?.total ?? 0) - rows.length),
  };
}

/**
 * The block's content, or null when there is nothing to show: the profile document then carries
 * no `interests` key at all, and its hash stays what it was for everyone without déport or
 * citation. Null too before the migration has created the tables.
 */
export async function readProfileInterests(politicianId: string): Promise<ProfileInterests | null> {
  try {
    const deports = await readDeports(politicianId);
    const cited = await readCitedOrganizations(politicianId);
    if (deports.length === 0 && cited.list.length === 0) return null;
    return { deports, citedOrganizations: cited.list, citedOrganizationsMore: cited.more };
  } catch (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
}
