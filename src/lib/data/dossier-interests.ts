import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import { isMissingTableError } from "@/lib/data/commune-population";
import {
  hatvpOrganizationUrl,
  organizationDisplayName,
  UNDISCLOSED_NAME_PATTERN,
} from "@/lib/interests/hatvp-registry";
import type { DossierDeclaredInterests } from "@/types/interests";

/**
 * Organisations that declared to the HATVP an action on this dossier. Never tied to an elected
 * official: the directory does not say whom they met.
 *
 * Ceiling: the busiest dossier, the budget bill for 2026, gathers 475 organisations in the
 * directory of 2027-01-01 (about 30 KB of rows). The list renders every name on the server, folded
 * past the first ones, up to `MAX_DOSSIER_ORGANIZATIONS`; past it, the rest is counted and the
 * directory linked. At ten times today's volume the plan is to split by first letter.
 */
export const MAX_DOSSIER_ORGANIZATIONS = 800;

type Row = {
  name: string;
  category: string | null;
  nationalId: string;
  activities: number;
  total: number;
};

export async function getDossierDeclaredInterests(
  dossierId: string
): Promise<DossierDeclaredInterests | null> {
  "use cache";
  cacheTag("dossiers", "declared-interests");
  cacheLife("synced");
  try {
    const rows = await db.$queryRaw<Row[]>(Prisma.sql`
      SELECT o."name", o."hatvpCategory" AS "category", o."nationalId",
             count(*)::int AS "activities", (count(*) OVER ())::int AS "total"
      FROM "InterestActivity" ia
      JOIN "Organization" o ON o."id" = ia."organizationId"
      WHERE ia."dossierId" = ${dossierId} AND ia."goneAt" IS NULL AND o."nationalId" IS NOT NULL
      GROUP BY o."id", o."name", o."hatvpCategory", o."nationalId"
      -- Names the source withholds ("[ND]", see organizationDisplayName) go last, by category.
      ORDER BY (o."name" ~ ${UNDISCLOSED_NAME_PATTERN}) ASC,
               CASE WHEN o."name" ~ ${UNDISCLOSED_NAME_PATTERN} THEN o."hatvpCategory" END ASC NULLS LAST,
               o."name" ASC, o."nationalId" ASC
      LIMIT ${MAX_DOSSIER_ORGANIZATIONS}
    `);
    if (rows.length === 0) return null;
    return {
      organizations: rows.map((r) => ({
        name: organizationDisplayName(r.name, r.category),
        category: r.category,
        activitiesCount: r.activities,
        hatvpUrl: hatvpOrganizationUrl(r.nationalId),
      })),
      more: Math.max(0, (rows[0]?.total ?? 0) - rows.length),
    };
  } catch (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
}
