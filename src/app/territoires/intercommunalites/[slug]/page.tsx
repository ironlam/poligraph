import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DEPARTMENTS, getDepartmentSlug } from "@/config/departments";
import { BudgetResume } from "@/components/territoires/BudgetResume";
import { CommunesMembres } from "@/components/territoires/CommunesMembres";
import { ConseilCommunautaire } from "@/components/territoires/ConseilCommunautaire";
import { SectionCard } from "@/components/territoires/CommuneSections";
import { EchelleTerritoires } from "@/components/territoires/EchelleTerritoires";
import { formatSituation } from "@/components/territoires/IntercommunaliteCard";
import { LigneSource } from "@/components/territoires/LigneSource";
import { TerritoireBandeau, type BandeauFait } from "@/components/territoires/TerritoireBandeau";
import { getComptesTerritoire } from "@/lib/data/territoire-comptes";
import {
  getConseilCommunautaire,
  getIntercommunalitePage,
  type IntercommunalitePage as Page,
} from "@/lib/data/territoire-intercommunalite";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { openGraph } from "@/lib/seo/open-graph";
import { territoireIntercommunaliteRobotsMetadata } from "@/lib/seo/territoire-robots";
import type { PhraseSegment } from "@/lib/territoires/commune-bandeau";
import { formatCount } from "@/lib/territoires/commune-display";
import { compteEnMots } from "@/lib/territoires/departement-bandeau";
import { echelleIntercommunalite } from "@/lib/territoires/echelle";
import { TERRITOIRES_OG_IMAGE } from "@/lib/territoires/og-image";
import { populationVintageLabel } from "@/lib/territoires/population-label";
import {
  intercommunaliteSirenFromSegment,
  isIntercommunaliteSegment,
  TERRITOIRES_PATH,
  territoireCommunePath,
  territoireDepartementPath,
  territoireIntercommunaliteBudgetPath,
  territoireIntercommunalitePath,
} from "@/lib/territoires/paths";

// Rendered per request and kept in Vercel's CDN cache, not in the ISR cache: one page per
// territory, read rarely and mostly by robots. See src/lib/cache/cdn-cache-headers.ts.
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
}

/** The SIREN finds the body, a wrong name in front of it is a 404. */
const load = cache(async (segment: string) => {
  const siren = intercommunaliteSirenFromSegment(segment);
  const page = siren ? await getIntercommunalitePage(siren) : null;
  return page && isIntercommunaliteSegment(segment, page.siren, page.name) ? page : null;
});

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Short mark of the nature, drawn as the large outline figure of the banner. */
const NATURE_SIGLE: Record<Page["nature"], string> = {
  CC: "CC",
  CA: "CA",
  CU: "CU",
  METRO: "MÉT",
  EPT: "EPT",
  MET69: "",
};

function departement(code: string) {
  const name = DEPARTMENTS[code]?.name;
  return name ? { code, name, href: territoireDepartementPath(getDepartmentSlug(name)) } : null;
}

/** « Brest Métropole réunit 8 communes du Finistère. » Pure wording, no figure computed. */
function phrase(page: Page): PhraseSegment[] {
  const n = page.membres.length;
  const communes = `${n} commune${n > 1 ? "s" : ""}`;
  const seul = page.departements.length === 1 ? departement(page.departements[0]!) : null;
  if (seul) {
    return [
      { text: `${page.name} réunit ${communes} du département ` },
      { text: seul.name, href: seul.href },
      { text: "." },
    ];
  }
  return [
    {
      text: `${page.name} réunit ${communes} réparties sur ${page.departements.length} départements.`,
    },
  ];
}

function faits(page: Page, situation: string): BandeauFait[] {
  const communes = compteEnMots(page.membres.length, "commune");
  const departements = page.departements.flatMap((c) => departement(c) ?? []);
  const deps = compteEnMots(page.departements.length, "département");
  const habitants = page.population;
  return [
    {
      label: "Communes",
      valeur: communes.valeur,
      legende: `${communes.nom} membres, INSEE au ${situation}`,
      legendeCourte: `${communes.nom} membres`,
      sourceHref: page.source.url ?? undefined,
    },
    habitants
      ? {
          label: "Habitants",
          valeur: formatCount(habitants.total),
          valeurCourte: compactCount(habitants.total),
          legende: `habitants, somme des populations municipales ${habitants.vintage.millesime} (${habitants.vintage.producer})`,
          legendeCourte: `habitants en ${habitants.vintage.millesime}`,
          sourceHref: habitants.vintage.sourceUrl,
        }
      : {
          label: "Habitants",
          valeur: "Non établi",
          legende: "Population d'une commune membre manquante ou d'une autre année.",
          legendeCourte: "population non établie",
        },
    {
      label: "Départements",
      valeur: deps.valeur,
      legende: departements.map((d) => `${d.name} (${d.code})`).join(", ") || deps.nom,
      legendeCourte: departements.length === 1 ? departements[0]!.name : deps.nom,
    },
  ];
}

/** « 213 k » on a phone, where three facts share one line. */
function compactCount(n: number): string {
  if (n < 10_000) return formatCount(n);
  const k = n / 1000;
  return n < 1_000_000
    ? `${Math.round(k).toLocaleString("fr-FR")} k`
    : `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = await load(slug);
  if (!page) return missingEntityMetadata("Intercommunalité introuvable");
  const conseil = await getConseilCommunautaire(page.siren);
  const title = page.name;
  const description = `${capitalize(page.natureLabel)} de ${page.membres.length} communes : les communes membres selon l'INSEE${conseil.state === "DISPONIBLE" ? " et la composition du conseil communautaire d'après le répertoire national des élus" : ""}.`;
  return {
    title,
    description,
    ...territoireIntercommunaliteRobotsMetadata({ conseilEtabli: conseil.state === "DISPONIBLE" }),
    openGraph: openGraph({ title, description, images: [TERRITOIRES_OG_IMAGE] }),
    alternates: { canonical: territoireIntercommunalitePath(page.siren, page.name) },
  };
}

export default async function IntercommunalitePage({ params }: PageProps) {
  const { slug } = await params;
  const page = await load(slug);
  if (!page) notFound();

  const [comptes, conseil] = await Promise.all([
    getComptesTerritoire("EPCI", page.siren),
    getConseilCommunautaire(page.siren),
  ]);
  const budgetHref = territoireIntercommunaliteBudgetPath(page.siren, page.name);
  const situation = formatSituation(page.situationDate);
  const plusieurs = page.departements.length > 1;
  const seul = plusieurs ? null : departement(page.departements[0]!);
  const membres = page.membres.map((m) => ({
    inseeCode: m.inseeCode,
    name: m.name,
    href: territoireCommunePath(m.inseeCode, m.name),
    population: m.population === null ? null : `${formatCount(m.population)} hab.`,
    departement: plusieurs ? m.departmentCode : null,
  }));

  return (
    <>
      <TerritoireBandeau
        titreId="intercommunalite-titre"
        filAriane={[
          { label: "Territoires", href: TERRITOIRES_PATH },
          ...(seul ? [{ label: `${seul.name} (${seul.code})`, href: seul.href }] : []),
          { label: page.name },
        ]}
        nom={page.name}
        code={NATURE_SIGLE[page.nature]}
        identite={`${capitalize(page.natureLabel)} · SIREN ${page.siren}`}
        phrase={phrase(page)}
        faits={faits(page, situation)}
      />

      <div className="territoire-lecture container mx-auto max-w-6xl px-4 py-6 md:py-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 space-y-6">
            {/* Who decides first, as on the commune page. */}
            <ConseilCommunautaire conseil={conseil} />
            <SectionCard id="communes" title="Les communes membres">
              <p className="mb-4 text-sm text-muted-foreground">
                Par ordre alphabétique. Chaque commune a sa page.
              </p>
              <CommunesMembres membres={membres} />
              <LigneSource
                className="mt-4"
                periode={`Situation au ${situation}`}
                sources={[
                  page.source,
                  page.population
                    ? {
                        label: populationVintageLabel(page.population.vintage),
                        url: page.population.vintage.sourceUrl,
                      }
                    : null,
                ]}
                licence="Licence Ouverte 2.0"
              />
            </SectionCard>
            {/* Nothing until the OFGL batch is published: BudgetResume renders null. */}
            <BudgetResume comptes={comptes} scale="EPCI" budgetHref={budgetHref} />
          </div>
          <div className="space-y-4">
            <EchelleTerritoires
              barreaux={echelleIntercommunalite(
                page,
                comptes.dernierExercice !== null ? budgetHref : undefined
              )}
            />
          </div>
        </div>
      </div>
    </>
  );
}
