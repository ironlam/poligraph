import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  CommuneDecisionsBandeau,
  CommuneDecisionsSections,
} from "@/components/territoires/CommuneDecisions";
import { getCommuneDossier } from "@/lib/data/territoires";
import { getCommuneDecisions } from "@/lib/data/territoire-decisions";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { territoireCommuneRobotsMetadata } from "@/lib/seo/territoire-robots";
import {
  communeCodeFromSegment,
  isCommuneSegment,
  territoireCommuneDecisionsPath,
} from "@/lib/territoires/paths";
import { TERRITOIRES_OG_IMAGE } from "@/lib/territoires/og-image";
import { openGraph } from "@/lib/seo/open-graph";
import { communeSousPageTitle } from "@/lib/territoires/commune-display";

// Rendered per request and kept in Vercel's CDN cache, not in the ISR cache: one page per
// territory, read rarely and mostly by robots. See src/lib/cache/cdn-cache-headers.ts.
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ code: string }>;
}

/** The segment is `brest-29019` or the bare code. The code finds the commune, a wrong name is a 404. */
const loadDecisions = cache(async (segment: string) => {
  const code = communeCodeFromSegment(segment);
  const decisions = code ? await getCommuneDecisions(code) : null;
  return decisions && isCommuneSegment(segment, code!, decisions.commune.name) ? decisions : null;
});
const loadDossier = cache((segment: string) => {
  const code = communeCodeFromSegment(segment);
  return code ? getCommuneDossier(code) : null;
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  const [decisions, dossier] = await Promise.all([loadDecisions(code), loadDossier(code)]);
  // No published decision: the page does not exist, it is never an empty indexable shell.
  if (!decisions || !dossier) return missingEntityMetadata("Décisions introuvables");

  const title = communeSousPageTitle(dossier.identity, "decisions");
  const description = `Décisions du conseil municipal de ${decisions.commune.name}, datées et sourcées, classées par période institutionnelle.`;
  return {
    title,
    description,
    // A sub-page inherits the verdict of its commune page (AGENTS.md §5).
    ...territoireCommuneRobotsMetadata({
      population: dossier.population.value,
      maireEtabli: dossier.maire.state === "ETABLI",
    }),
    openGraph: openGraph({ title, description, images: [TERRITOIRES_OG_IMAGE] }),
    alternates: {
      canonical: territoireCommuneDecisionsPath(
        decisions.commune.inseeCode,
        decisions.commune.name
      ),
    },
  };
}

export default async function CommuneDecisionsPage({ params }: PageProps) {
  const { code } = await params;
  const decisions = await loadDecisions(code);
  if (!decisions) notFound();

  return (
    <>
      <CommuneDecisionsBandeau
        inseeCode={decisions.commune.inseeCode}
        name={decisions.commune.name}
      />
      <div className="container mx-auto max-w-6xl px-4 py-6 md:py-8">
        <CommuneDecisionsSections data={decisions} />
      </div>
    </>
  );
}
