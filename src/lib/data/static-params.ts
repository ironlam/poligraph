import { db } from "@/lib/db";
import { PUBLIC_PARTY_WHERE } from "@/lib/api/public-contract";

/**
 * What `generateStaticParams` prebuilds at build time. Every other URL of these routes is rendered
 * on its first request. Each list is bounded: a build never walks a whole table.
 */
const PREBUILT = 50;

/** Slugs of the most prominent politicians, for `/politiques/[slug]` and its sub-pages. */
export async function getPrebuiltPoliticianSlugs(): Promise<string[]> {
  const politicians = await db.politician.findMany({
    select: { slug: true },
    orderBy: { prominenceScore: "desc" },
    take: PREBUILT,
  });
  return politicians.map((p) => p.slug);
}

/**
 * Slugs of public parties, for `/partis/[slug]`. `Party.slug` is nullable and a slugless party has
 * no URL, so it cannot be a static param: Next rejects `{ slug: null }` and fails the whole build.
 * Same filter as the sitemap and `/affaires/parti/[slug]`.
 */
export async function getPrebuiltPartySlugs(): Promise<string[]> {
  const parties = await db.party.findMany({
    where: PUBLIC_PARTY_WHERE,
    select: { slug: true },
    orderBy: { name: "asc" },
    take: PREBUILT,
  });
  return parties.flatMap((p) => (p.slug ? [p.slug] : []));
}

/** INSEE codes of the most populated communes, for the municipal pages. */
export async function getPrebuiltCommuneCodes(): Promise<string[]> {
  const communes = await db.commune.findMany({
    select: { id: true },
    orderBy: { population: "desc" },
    take: PREBUILT,
  });
  return communes.map((c) => c.id);
}
