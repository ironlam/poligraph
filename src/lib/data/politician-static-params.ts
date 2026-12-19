import { db } from "@/lib/db";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";

/**
 * Slugs of the politician pages prebuilt at build time (`/politiques/[slug]` and its sub-pages),
 * the most prominent first; the others render on their first request. Published politicians only:
 * a draft has no public page, so prebuilding it would spend a build slot on a 404.
 */
export async function getPrebuiltPoliticianSlugs(): Promise<string[]> {
  const politicians = await db.politician.findMany({
    where: PUBLIC_POLITICIAN_WHERE,
    select: { slug: true },
    orderBy: { prominenceScore: "desc" },
    take: 50,
  });
  return politicians.map((p) => p.slug);
}
