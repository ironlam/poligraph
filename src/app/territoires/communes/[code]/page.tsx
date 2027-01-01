import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE_URL } from "@/config/site";
import { aUneMairie } from "@/config/territoires-agir";
import { AdministrativeAreaJsonLd } from "@/components/seo/JsonLd";
import { Agir } from "@/components/territoires/Agir";
import { CommuneBandeau } from "@/components/territoires/CommuneBandeau";
import { EchelleTerritoires } from "@/components/territoires/EchelleTerritoires";
import { CommunesVoisines } from "@/components/territoires/CommunesVoisines";
import { getCommunesVoisines } from "@/lib/data/territoire-voisines";
import { FilTerritoire } from "@/components/territoires/FilTerritoire";
import { TerritoireOnglets } from "@/components/territoires/TerritoireOnglets";
import { VotesParlementaires, type VotesMode } from "@/components/territoires/VotesParlementaires";
import { getVotesDeputesDepartement } from "@/lib/data/territoire-votes";
import { echelleCommune } from "@/lib/territoires/echelle";
import {
  CommuneSidebar,
  ElectionsSection,
  ParlementSection,
  QuiDecideSection,
} from "@/components/territoires/CommuneSections";
import { getCommuneDossier } from "@/lib/data/territoires";
import {
  getCommuneDelegationSpeciale,
  getCommuneElectionAnnulee,
} from "@/lib/data/territoire-annulation";
import { getCommuneElections } from "@/lib/data/territoire-elections";
import { getCommuneChiffres } from "@/lib/data/territoire-chiffres";
import { getFilTerritoire, getRapportsCrcTerritoire } from "@/lib/data/territoire-fil";
import { getCoordonneesTerritoire } from "@/lib/data/territoire-coordonnees";
import { getRendezVousCommune } from "@/lib/data/commune-rendez-vous";
import { RendezVousPublics } from "@/components/rendez-vous/RendezVousPublics";
import { RapportsCrc } from "@/components/territoires/RapportsCrc";
import { getParrainagesCommuneBlocs } from "@/lib/data/parrainages";
import { ParrainagesCommune } from "@/components/parrainages/ParrainagesTerritoire";
import {
  chiffresSourceLignes,
  hasChiffres,
  TerritoireChiffres,
} from "@/components/territoires/TerritoireChiffres";
import { communeScrutins } from "@/lib/territoires/commune-elections";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { territoireCommuneRobotsMetadata } from "@/lib/seo/territoire-robots";
import { communeDescription, communeTitle } from "@/lib/territoires/commune-display";
import {
  communeCodeFromSegment,
  isCommuneSegment,
  territoireCommuneBudgetPath,
  territoireCommunePath,
  territoireDepartementPath,
} from "@/lib/territoires/paths";
import { TERRITOIRES_OG_IMAGE } from "@/lib/territoires/og-image";
import { openGraph } from "@/lib/seo/open-graph";
import { BudgetResume } from "@/components/territoires/BudgetResume";
import { getComptesTerritoire, getEchellesComptesPubliees } from "@/lib/data/territoire-comptes";

/**
 * Rendered per request and kept in Vercel's CDN cache (see `CDN_PAGE_CACHE_HEADERS` in
 * next.config.ts), not in the ISR cache. Most communes are read rarely, mostly by robots: as ISR
 * pages, almost every visit wrote the whole page again (HTML, RSC and segment files) to the
 * durable cache. See cdn-cache-headers.ts. The data readers keep their "use cache" boundaries.
 */
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ code: string }>;
}

/** The segment is `brest-29019` or the bare code. The code finds the commune, a wrong name is a 404. */
const loadDossier = cache(async (segment: string) => {
  const code = communeCodeFromSegment(segment);
  const dossier = code ? await getCommuneDossier(code) : null;
  return dossier && isCommuneSegment(segment, code!, dossier.identity.name) ? dossier : null;
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  const dossier = await loadDossier(code);
  if (!dossier) return missingEntityMetadata("Commune introuvable");

  const title = communeTitle(dossier);
  const description = communeDescription(dossier);
  return {
    title,
    description,
    ...territoireCommuneRobotsMetadata({
      population: dossier.population.value,
      maireEtabli: dossier.maire.state === "ETABLI",
    }),
    openGraph: openGraph({ title, description, images: [TERRITOIRES_OG_IMAGE] }),
    // The readable address, whatever name the request carried in front of the code.
    alternates: {
      canonical: territoireCommunePath(dossier.identity.inseeCode, dossier.identity.name),
    },
  };
}

export default async function TerritoireCommunePage({ params }: PageProps) {
  const { code } = await params;
  const dossier = await loadDossier(code);
  if (!dossier) notFound();

  const { identity } = dossier;
  // The dossier knows 2026 and the presidential only: the earlier municipales come from the
  // elections reader, so the count and the lines match the dedicated page.
  const [
    elections,
    chiffres,
    votes,
    fil,
    parrainages,
    comptes,
    echellesComptes,
    rapports,
    rendezVous,
    coordonnees,
    annulation,
    delegation,
    voisines,
  ] = await Promise.all([
    getCommuneElections(identity.inseeCode),
    getCommuneChiffres(identity.inseeCode),
    getVotesDeputesDepartement(identity.department.code),
    getFilTerritoire("COM", identity.inseeCode),
    getParrainagesCommuneBlocs(identity.inseeCode),
    getComptesTerritoire("COM", identity.inseeCode),
    getEchellesComptesPubliees(),
    getRapportsCrcTerritoire("COM", identity.inseeCode),
    getRendezVousCommune(identity.inseeCode),
    // No town hall, no sheet to read.
    aUneMairie(identity.department.code)
      ? getCoordonneesTerritoire("COM", identity.inseeCode)
      : null,
    getCommuneElectionAnnulee(identity.inseeCode),
    getCommuneDelegationSpeciale(identity.inseeCode),
    getCommunesVoisines(identity.inseeCode),
  ]);
  // A name only when the base establishes one deputy for the commune; otherwise no name.
  const { deputes } = dossier.parlement;
  const depute =
    deputes.couvertureCirconscriptions !== "PLUSIEURS" && deputes.state === "DISPONIBLE"
      ? deputes.deputes[0]
      : undefined;
  const votesMode: VotesMode = depute
    ? { kind: "depute", depute: { slug: depute.slug, fullName: depute.fullName } }
    : { kind: "renvoi" };
  const scrutins =
    elections?.scrutins ??
    communeScrutins(dossier.elections, identity.inseeCode, [], dossier.scrutinsAgreges);
  // One word each, five at most: the tabs share one line on a phone. Sub-pages are linked from
  // their own section.
  const onglets = [
    { href: "#vos-elus", label: "Élus" },
    { href: "#parlement", label: "Parlement" },
    ...(hasChiffres(chiffres) ? [{ href: "#chiffres", label: "Chiffres" }] : []),
    { href: "#elections", label: "Élections" },
    ...(aUneMairie(identity.department.code) ? [{ href: "#agir", label: "Agir" }] : []),
  ];
  const interco = dossier.intercommunalite;
  const intercommunalites =
    interco?.state === "DISPONIBLE" ? interco.intercommunalites.map((i) => i.name) : [];
  const departmentName = identity.department.name ?? identity.territoireHorsRegion?.name ?? null;

  return (
    <>
      <AdministrativeAreaJsonLd
        name={identity.name}
        url={`${SITE_URL}${territoireCommunePath(identity.inseeCode, identity.name)}`}
        identifier={{ propertyID: "Code INSEE", value: identity.inseeCode }}
        containedInPlace={
          departmentName
            ? {
                name: departmentName,
                ...(identity.department.slug && {
                  url: `${SITE_URL}${territoireDepartementPath(identity.department.slug)}`,
                }),
              }
            : undefined
        }
      />
      <CommuneBandeau dossier={dossier} />
      <TerritoireOnglets onglets={onglets} />

      <div className="territoire-lecture container mx-auto max-w-6xl px-4 py-6 md:py-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 space-y-6">
            {rendezVous && <RendezVousPublics page="commune" rendezVous={rendezVous} />}
            <FilTerritoire evenements={fil} />
            <QuiDecideSection dossier={dossier} annulation={annulation} delegation={delegation} />
            {/* The accounts of the town hall, under the « Élus » tab (D28: not with the figures). */}
            <BudgetResume
              comptes={comptes}
              scale="COM"
              budgetHref={territoireCommuneBudgetPath(identity.inseeCode, identity.name)}
              intercommunalites={intercommunalites}
            />
            <RapportsCrc rapports={rapports} />
            <ParlementSection dossier={dossier} />
            <VotesParlementaires votes={votes} mode={votesMode} />
            {hasChiffres(chiffres) && <TerritoireChiffres chiffres={chiffres} />}
            <ElectionsSection dossier={dossier} scrutins={scrutins} annulation={annulation}>
              <ParrainagesCommune blocs={parrainages} />
            </ElectionsSection>
            <Agir departmentCode={identity.department.code} coordonnees={coordonnees} />
          </div>
          <div className="space-y-4">
            <EchelleTerritoires
              barreaux={echelleCommune(dossier, {
                commune: comptes.dernierExercice !== null,
                echelles: echellesComptes,
              })}
            />
            <CommunesVoisines communes={voisines} />
            <CommuneSidebar
              dossier={dossier}
              chiffresSources={hasChiffres(chiffres) ? chiffresSourceLignes(chiffres) : []}
            />
          </div>
        </div>
      </div>
    </>
  );
}
