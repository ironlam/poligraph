import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BudgetPage } from "@/components/territoires/BudgetPage";
import { getComptesTerritoire } from "@/lib/data/territoire-comptes";
import { getIntercommunalitePage } from "@/lib/data/territoire-intercommunalite";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { openGraph } from "@/lib/seo/open-graph";
import { TERRITOIRE_INTERCOMMUNALITE_BUDGET_ROBOTS } from "@/lib/seo/territoire-robots";
import { TERRITOIRES_OG_IMAGE } from "@/lib/territoires/og-image";
import {
  intercommunaliteSirenFromSegment,
  isIntercommunaliteSegment,
  territoireIntercommunaliteBudgetPath,
  territoireIntercommunalitePath,
} from "@/lib/territoires/paths";

// Rendered per request and kept in Vercel's CDN cache, not in the ISR cache: one page per
// territory, read rarely and mostly by robots. See src/lib/cache/cdn-cache-headers.ts.
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
}

/** The intercommunality and its published accounts; null while either is missing (a 404). */
const loadBudget = cache(async (segment: string) => {
  const siren = intercommunaliteSirenFromSegment(segment);
  if (!siren) return null;
  const [page, comptes] = await Promise.all([
    getIntercommunalitePage(siren),
    getComptesTerritoire("EPCI", siren),
  ]);
  if (!page || !isIntercommunaliteSegment(segment, page.siren, page.name)) return null;
  return comptes.dernierExercice === null ? null : { name: page.name, siren, comptes };
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await loadBudget(slug);
  if (!data) return missingEntityMetadata("Comptes introuvables");
  const title = `${data.name} : comptes de l'intercommunalité`;
  const description = `Dépenses, dette et épargne de ${data.name}, exercice par exercice jusqu'en ${data.comptes.dernierExercice}, d'après les comptes publiés par l'OFGL.`;
  return {
    title,
    description,
    ...TERRITOIRE_INTERCOMMUNALITE_BUDGET_ROBOTS,
    openGraph: openGraph({ title, description, images: [TERRITOIRES_OG_IMAGE] }),
    alternates: { canonical: territoireIntercommunaliteBudgetPath(data.siren, data.name) },
  };
}

export default async function IntercommunaliteBudgetPage({ params }: PageProps) {
  const { slug } = await params;
  const data = await loadBudget(slug);
  if (!data) notFound();
  return (
    <BudgetPage
      retour={{ label: data.name, href: territoireIntercommunalitePath(data.siren, data.name) }}
      titre={`Les comptes de l'intercommunalité : ${data.name}`}
      comptes={data.comptes}
      scale="EPCI"
    />
  );
}
