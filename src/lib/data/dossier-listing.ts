import { db } from "@/lib/db";
import {
  DossierStatus as DossierStatusEnum,
  ThemeCategory as ThemeCategoryEnum,
  type ThemeCategory,
} from "@/generated/prisma";
import { pickEnumValue } from "@/lib/data/enum-guards";

/** Reads of the legislative dossiers listing, `/parlement/dossiers`. Read on every request. */
const ITEMS_PER_PAGE = 15;

export async function getDossiers(status?: string, theme?: string, sort?: string, page = 1) {
  const skip = (page - 1) * ITEMS_PER_PAGE;

  // Whitelist guard: `status` and `theme` arrive raw from the query string, and
  // an out-of-enum value makes Prisma throw mid-stream (200 + empty listing).
  const where: Record<string, unknown> = {};
  const safeStatus = pickEnumValue(status, DossierStatusEnum);
  if (safeStatus) {
    where.status = safeStatus;
  }
  const safeTheme = pickEnumValue(theme, ThemeCategoryEnum);
  if (safeTheme) {
    where.theme = safeTheme;
  }

  const orderBy =
    sort === "updated"
      ? [{ updatedAt: "desc" as const }]
      : sort === "status"
        ? [{ status: "asc" as const }, { filingDate: "desc" as const }]
        : [{ filingDate: "desc" as const }];

  const [dossiers, total] = await Promise.all([
    db.legislativeDossier.findMany({
      where,
      orderBy,
      skip,
      take: ITEMS_PER_PAGE,
      include: {
        _count: {
          select: { amendments: true },
        },
      },
    }),
    db.legislativeDossier.count({ where }),
  ]);

  return {
    dossiers,
    total,
    page,
    totalPages: Math.ceil(total / ITEMS_PER_PAGE),
  };
}

export async function getStatusCounts() {
  const counts = await db.legislativeDossier.groupBy({
    by: ["status"],
    _count: { status: true },
  });

  return Object.fromEntries(counts.map((c) => [c.status, c._count.status]));
}

export async function getThemeCounts() {
  const counts = await db.legislativeDossier.groupBy({
    by: ["theme"],
    _count: { theme: true },
    orderBy: { _count: { theme: "desc" } },
  });

  return counts
    .filter((c) => c.theme !== null)
    .map((c) => ({ theme: c.theme as ThemeCategory, count: c._count.theme }));
}
