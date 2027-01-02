import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  CommuneElectionsBandeau,
  CommuneElectionsSections,
} from "@/components/territoires/CommuneElectionsPage";
import { getCommuneElections } from "@/lib/data/territoire-elections";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { territoireCommuneRobotsMetadata } from "@/lib/seo/territoire-robots";
import {
  communeCodeFromSegment,
  isCommuneSegment,
  territoireCommuneElectionsPath,
} from "@/lib/territoires/paths";
import { TERRITOIRES_OG_IMAGE } from "@/lib/territoires/og-image";
import { openGraph } from "@/lib/seo/open-graph";
import { communeSousPageTitle } from "@/lib/territoires/commune-display";

// Rendered per request and kept in Vercel's CDN cache, not in the ISR cache: one page per
// territory, read rarely and mostly by robots. See src/lib/cache/cdn-cache-headers.ts.
// The page reads no `searchParams`: a query would split the cached copy (the types are anchors).
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ code: string }>;
}

/** The segment is `brest-29019` or the bare code. The code finds the commune, a wrong name is a 404. */
const loadElections = cache(async (segment: string) => {
  const code = communeCodeFromSegment(segment);
  const data = code ? await getCommuneElections(code) : null;
  return data && isCommuneSegment(segment, code!, data.commune.name) ? data : null;
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  const data = await loadElections(code);
  // No result: the page does not exist, it is never an empty indexable shell.
  if (!data) return missingEntityMetadata("Élections introuvables");

  const title = communeSousPageTitle(
    { name: data.commune.name, department: { code: data.commune.departmentCode } },
    "elections"
  );
  const description = `Résultats des scrutins de ${data.commune.name} (municipales, présidentielle), sourcés, sans étiquette politique.`;
  const verdict = territoireCommuneRobotsMetadata(data.indexSignals);
  return {
    title,
    description,
    // A sub-page inherits the verdict of its commune page (AGENTS.md §5).
    robots: verdict.robots,
    openGraph: openGraph({ title, description, images: [TERRITOIRES_OG_IMAGE] }),
    alternates: {
      canonical: territoireCommuneElectionsPath(data.commune.inseeCode, data.commune.name),
    },
  };
}

export default async function CommuneElectionsPage({ params }: PageProps) {
  const { code } = await params;
  const data = await loadElections(code);
  if (!data) notFound();

  return (
    <>
      <CommuneElectionsBandeau inseeCode={data.commune.inseeCode} name={data.commune.name} />
      <div className="container mx-auto max-w-6xl px-4 py-6 md:py-8">
        <CommuneElectionsSections data={data} />
      </div>
    </>
  );
}
