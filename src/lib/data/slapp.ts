import { cacheTag, cacheLife } from "next/cache";
import { db } from "@/lib/db";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { getPublishedAffairWhere } from "@/lib/affairs/public-filters";
import type { AffairStatus } from "@/types";
import { AffairStatus as AffairStatusEnum } from "@/generated/prisma";
import { isSlappPublishableStatus } from "@/config/slapp";

export type SlappAffairFilters = {
  status?: AffairStatus;
  limit?: number;
};

/** Closed procedures only: an ongoing case never shows, whatever its qualification. */
const PUBLISHABLE_SLAPP_STATUSES = (Object.values(AffairStatusEnum) as AffairStatus[]).filter(
  isSlappPublishableStatus
);

function getPublicSlappWhere(status?: AffairStatus) {
  let statusWhere: { status: AffairStatus | { in: AffairStatus[] } } = {
    status: { in: PUBLISHABLE_SLAPP_STATUSES },
  };
  if (status) {
    statusWhere = { status: { in: PUBLISHABLE_SLAPP_STATUSES.filter((s) => s === status) } };
  }
  return {
    ...getPublishedAffairWhere(),
    isSlapp: true,
    // A case stored under an earlier rule shows only if a judge or a named third party qualified
    // it: the rule applies to what is public, not only to new writes.
    slappCriteria: { path: ["externalQualification", "met"], equals: true },
    ...statusWhere,
    politician: PUBLIC_POLITICIAN_WHERE,
  };
}

export async function getSlappAffairs(filters: SlappAffairFilters) {
  "use cache";
  cacheTag("affairs", "slapp");
  cacheLife("synced");

  return db.affair.findMany({
    where: getPublicSlappWhere(filters.status),
    take: filters.limit,
    orderBy: { slappQualifiedAt: "desc" },
    include: {
      politician: {
        select: {
          id: true,
          slug: true,
          firstName: true,
          lastName: true,
          photoUrl: true,
        },
      },
      sources: { take: 3 },
    },
  });
}

export async function getSlappStats() {
  "use cache";
  cacheTag("affairs", "slapp");
  cacheLife("synced");

  const [total, byStatusRaw] = await Promise.all([
    db.affair.count({
      where: getPublicSlappWhere(),
    }),
    db.affair.groupBy({
      by: ["status"],
      where: getPublicSlappWhere(),
      _count: { _all: true },
    }),
  ]);

  const byStatus: Record<string, number> = {};
  for (const row of byStatusRaw) {
    byStatus[row.status as string] = row._count._all;
  }

  return { total, byStatus };
}
