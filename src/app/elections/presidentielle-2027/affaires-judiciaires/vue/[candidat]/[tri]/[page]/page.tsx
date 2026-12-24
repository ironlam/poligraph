import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPresidentialAffairs } from "@/lib/data/presidentielle-affaires";
import {
  PRESIDENTIAL_AFFAIRS_PATH,
  parsePresidentialAffairsSegments,
} from "@/lib/presidentielle/affaires-listing";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";
import {
  PRESIDENTIAL_AFFAIRS_DESCRIPTION,
  PRESIDENTIAL_AFFAIRS_TITLE,
  PresidentialAffairsListing,
} from "../../../../presidential-affairs-listing";

/**
 * Internal target of `/elections/presidentielle-2027/affaires-judiciaires?candidat=…&tri=…&page=…`
 * (rewritten by src/proxy.ts, see presidentialAffairsRewritePath). One ISR entry per view,
 * rendered on first request: nothing is prerendered at build. The views are few (candidates with
 * an affair, three sorts, a handful of pages) and purged by the same tags as the bare listing.
 */
export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

interface PageProps {
  params: Promise<{ candidat: string; tri: string; page: string }>;
}

async function loadView(params: PageProps["params"]) {
  const { candidat, tri, page } = await params;
  const view = parsePresidentialAffairsSegments(candidat, tri, page);
  if (view === null) return null;
  const data = await getPresidentialAffairs(PRESIDENTIELLE_2027_SLUG, {
    page: view.page,
    candidat: view.candidat ?? undefined,
    tri: view.tri,
  });
  // A candidate with no published affair, or a page past the end: no such view of the listing.
  if (view.candidat !== null && data.candidat === null) return null;
  if (view.page > 1 && data.affairs.length === 0) return null;
  return { view, data };
}

/** Every view is noindex,follow with the bare listing as canonical, as before the rewrite. */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const loaded = await loadView(params);
  return {
    title: loaded === null ? "Affaires introuvables" : PRESIDENTIAL_AFFAIRS_TITLE,
    description: PRESIDENTIAL_AFFAIRS_DESCRIPTION,
    ...listingRobotsMetadata(true),
    alternates: { canonical: PRESIDENTIAL_AFFAIRS_PATH },
  };
}

export default async function PresidentialAffairsViewPage({ params }: PageProps) {
  const loaded = await loadView(params);
  if (loaded === null) notFound();
  return <PresidentialAffairsListing data={loaded.data} page={loaded.view.page} />;
}
