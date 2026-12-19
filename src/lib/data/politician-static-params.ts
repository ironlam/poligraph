import { db } from "@/lib/db";

/**
 * Slugs of the politician pages prebuilt at build time (`/politiques/[slug]` and its sub-pages),
 * the most prominent first; the others render on their first request.
 */
export async function getPrebuiltPoliticianSlugs(): Promise<string[]> {
  const politicians = await db.politician.findMany({
    select: { slug: true },
    orderBy: { prominenceScore: "desc" },
    take: 50,
  });
  return politicians.map((p) => p.slug);
}
