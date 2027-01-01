import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { appliqueRegimeCommun, CONSEIL_PAGE_MIN_POPULATION } from "@/config/conseil-municipal";
import { aUneMairie } from "@/config/territoires-agir";
import { CommuneConseilSections } from "@/components/territoires/CommuneConseil";
import { CommuneSousPageBandeau } from "@/components/territoires/CommuneSousPageBandeau";
import { getCommuneDossier } from "@/lib/data/territoires";
import { getSeancesConseil } from "@/lib/data/territoire-conseil";
import { getCoordonneesTerritoire } from "@/lib/data/territoire-coordonnees";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { openGraph } from "@/lib/seo/open-graph";
import { communeSousPageTitle } from "@/lib/territoires/commune-display";
import { conseilMunicipalRobotsMetadata } from "@/lib/seo/territoire-robots";
import { TERRITOIRES_OG_IMAGE } from "@/lib/territoires/og-image";
import {
  communeCodeFromSegment,
  territoireCommunePath,
  territoireCommuneConseilPath,
} from "@/lib/territoires/paths";

// Rendered per request and kept in Vercel's CDN cache, not in the ISR cache, like the commune
// page it belongs to. See src/lib/cache/cdn-cache-headers.ts.
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ code: string }>;
}

/**
 * The page exists for a commune of the trial (CONSEIL_PAGE_MIN_POPULATION and more) that has a
 * town hall and a council: elsewhere it is a 404, never an empty shell. Only the readable
 * segment (`brest-29019`) answers: the page never had a bare-code address, and a second address
 * would be a second CDN entry that a publication does not purge.
 */
const loadDossier = cache(async (segment: string) => {
  const code = communeCodeFromSegment(segment);
  const dossier = code ? await getCommuneDossier(code) : null;
  if (!dossier) return null;
  const canonique = territoireCommunePath(code!, dossier.identity.name);
  if (`/territoires/communes/${decodeSegment(segment)}` !== canonique) return null;
  if ((dossier.population.value ?? 0) < CONSEIL_PAGE_MIN_POPULATION) return null;
  if (!aUneMairie(dossier.identity.department.code)) return null;
  return dossier;
});

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

const loadSeances = cache((inseeCode: string) => getSeancesConseil(inseeCode));

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  const dossier = await loadDossier(code);
  if (!dossier) return missingEntityMetadata("Conseil municipal introuvable");
  const { identity } = dossier;
  const seances = await loadSeances(identity.inseeCode);

  const title = communeSousPageTitle(identity, "conseil");
  const description =
    seances.seances.length > 0
      ? `${identity.name} : ordres du jour, listes des délibérations, procès-verbaux et vidéos des séances du conseil municipal publiés par la commune, et les élus du conseil.`
      : `${identity.name} : les élus du conseil municipal, où assister aux séances et où trouver les procès-verbaux publiés par la commune.`;
  return {
    title,
    description,
    ...conseilMunicipalRobotsMetadata({
      population: dossier.population.value,
      maireEtabli: dossier.maire.state === "ETABLI",
      documentsPublies: seances.total,
    }),
    openGraph: openGraph({ title, description, images: [TERRITOIRES_OG_IMAGE] }),
    alternates: { canonical: territoireCommuneConseilPath(identity.inseeCode, identity.name) },
  };
}

export default async function CommuneConseilPage({ params }: PageProps) {
  const { code } = await params;
  const dossier = await loadDossier(code);
  if (!dossier) notFound();
  const { identity } = dossier;

  const [seances, coordonnees] = await Promise.all([
    loadSeances(identity.inseeCode),
    getCoordonneesTerritoire("COM", identity.inseeCode),
  ]);

  return (
    <>
      <CommuneSousPageBandeau
        inseeCode={identity.inseeCode}
        name={identity.name}
        titre={`${identity.name} : conseil municipal`}
      />
      <div className="container mx-auto max-w-4xl px-4 py-6 md:py-8">
        <CommuneConseilSections
          commune={{
            inseeCode: identity.inseeCode,
            name: identity.name,
            departmentCode: identity.department.code,
          }}
          seances={seances}
          conseil={dossier.conseilMunicipal}
          coordonnees={coordonnees}
          regimeCommun={appliqueRegimeCommun(identity.department.code)}
          decisionsPubliees={dossier.decisionsPubliees}
          aujourdhui={new Date().toISOString().slice(0, 10)}
        />
      </div>
    </>
  );
}
