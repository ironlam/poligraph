import type { Metadata } from "next";
import { getPresidentialAffairs } from "@/lib/data/presidentielle-affaires";
import { PRESIDENTIAL_AFFAIRS_PATH } from "@/lib/presidentielle/affaires-listing";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";
import {
  PRESIDENTIAL_AFFAIRS_DESCRIPTION,
  PRESIDENTIAL_AFFAIRS_TITLE,
  PresidentialAffairsListing,
} from "./presidential-affairs-listing";

// ISR: the default view, rendered once and purged with the "affairs" and candidacy tags of its
// readers. This page never reads `searchParams` (#1572), which would render it on every request:
// a URL with a candidate, a sort or a page is rewritten by src/proxy.ts to the cached internal
// route `vue/[candidat]/[tri]/[page]` (see presidentialAffairsRewritePath).
export const revalidate = 86400;

export async function generateMetadata(): Promise<Metadata> {
  const data = await getPresidentialAffairs(PRESIDENTIELLE_2027_SLUG);
  return {
    title: PRESIDENTIAL_AFFAIRS_TITLE,
    description: PRESIDENTIAL_AFFAIRS_DESCRIPTION,
    ...listingRobotsMetadata(data.total === 0),
    alternates: { canonical: PRESIDENTIAL_AFFAIRS_PATH },
  };
}

export default async function PresidentialAffairsPage() {
  const data = await getPresidentialAffairs(PRESIDENTIELLE_2027_SLUG);
  return <PresidentialAffairsListing data={data} page={1} />;
}
