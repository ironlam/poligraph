import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DEPARTMENTS, getDepartmentSlug } from "@/config/departments";
import { CantonConseillers } from "@/components/territoires/CantonConseillers";
import { CantonResultats } from "@/components/territoires/CantonResultats";
import { CommunesMembres } from "@/components/territoires/CommunesMembres";
import { SectionCard } from "@/components/territoires/CommuneSections";
import { EchelleTerritoires } from "@/components/territoires/EchelleTerritoires";
import { LigneSource } from "@/components/territoires/LigneSource";
import { TerritoireBandeau, type BandeauFait } from "@/components/territoires/TerritoireBandeau";
import { getCantonPage, type CantonPage as Page } from "@/lib/data/territoire-canton";
import { deCanton } from "@/lib/territoires/canton-nom";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { openGraph } from "@/lib/seo/open-graph";
import { territoireCantonRobotsMetadata } from "@/lib/seo/territoire-robots";
import type { PhraseSegment } from "@/lib/territoires/commune-bandeau";
import { formatCount } from "@/lib/territoires/commune-display";
import { compteEnMots } from "@/lib/territoires/departement-bandeau";
import { echelleCanton } from "@/lib/territoires/echelle";
import { TERRITOIRES_OG_IMAGE } from "@/lib/territoires/og-image";
import {
  cantonCodeFromSegment,
  isCantonSegment,
  TERRITOIRES_PATH,
  territoireCantonPath,
  territoireCommunePath,
  territoireDepartementPath,
} from "@/lib/territoires/paths";

// Rendered per request and kept in Vercel's CDN cache, not in the ISR cache: one page per
// territory, read rarely and mostly by robots. See src/lib/cache/cdn-cache-headers.ts.
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
}

/** The code finds the canton, a wrong name in front of it is a 404. */
const load = cache(async (segment: string) => {
  const code = cantonCodeFromSegment(segment);
  const page = code ? await getCantonPage(code) : null;
  return page && isCantonSegment(segment, page.code, page.name) ? page : null;
});

function departement(code: string) {
  const name = DEPARTMENTS[code]?.name;
  return name ? { code, name, href: territoireDepartementPath(getDepartmentSlug(name)) } : null;
}

const plural = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** « Le canton de Brest-1 regroupe 3 communes du département Finistère, dont 1 en partie. » */
function phrase(page: Page): PhraseSegment[] {
  const dep = departement(page.departmentCode);
  const sujet = `Le canton ${deCanton(page.name)}`;
  const partagees = page.communes.filter((c) => c.partagee).length;
  const fin: PhraseSegment[] = dep
    ? [{ text: " du département " }, { text: dep.name, href: dep.href }]
    : [];
  if (page.communes.length === 1) {
    const c = page.communes[0]!;
    return [
      {
        text: c.partagee
          ? `${sujet} couvre une partie de la commune de `
          : `${sujet} correspond à la commune de `,
      },
      { text: c.name, href: territoireCommunePath(c.inseeCode, c.name) },
      ...fin,
      { text: "." },
    ];
  }
  return [
    { text: `${sujet} regroupe ${plural(page.communes.length, "commune")}` },
    ...fin,
    { text: partagees > 0 ? `, dont ${partagees} en partie.` : "." },
  ];
}

function faits(page: Page): BandeauFait[] {
  const communes = compteEnMots(page.communes.length, "commune");
  const partagees = page.communes.filter((c) => c.partagee).length;
  const elus = page.conseillers.length;
  return [
    {
      label: "Communes",
      valeur: communes.valeur,
      legende:
        partagees > 0
          ? `${communes.nom}, dont ${partagees} en partie (périmètre de 2021)`
          : `${communes.nom} (périmètre de 2021)`,
      legendeCourte: partagees > 0 ? `dont ${partagees} en partie` : communes.nom,
    },
    page.population
      ? {
          label: "Habitants",
          valeur: formatCount(page.population.total),
          valeurCourte: compactCount(page.population.total),
          legende: `habitants, somme des populations municipales ${page.population.millesime} (${page.population.producer})`,
          legendeCourte: `habitants en ${page.population.millesime}`,
          sourceHref: page.population.sourceUrl,
        }
      : {
          label: "Habitants",
          valeur: "Non établi",
          legende:
            partagees > 0
              ? "Une commune n'est qu'en partie dans le canton : sa population ne s'y additionne pas."
              : "Population d'une commune manquante ou d'une autre année.",
          legendeCourte: "population non établie",
        },
    {
      label: "Conseillers",
      valeur: elus > 0 ? String(elus) : "Non établi",
      legende:
        elus > 0
          ? `${elus > 1 ? "conseillers départementaux" : "conseiller départemental"} en fonction selon le répertoire`
          : "Aucun conseiller de ce canton dans le répertoire national des élus.",
      legendeCourte: elus > 1 ? "conseillers en fonction" : "en fonction",
    },
  ];
}

/** « 23 k » on a phone, where three facts share one line. */
function compactCount(n: number): string {
  if (n < 10_000) return formatCount(n);
  return `${Math.round(n / 1000).toLocaleString("fr-FR")} k`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = await load(slug);
  if (!page) return missingEntityMetadata("Canton introuvable");
  const dep = DEPARTMENTS[page.departmentCode]?.name;
  const title = `Canton ${deCanton(page.name)}${dep ? ` (${dep})` : ""}`;
  const description = `Le binôme en fonction, les résultats des départementales de 2021 et les ${plural(page.communes.length, "commune")} du canton ${deCanton(page.name)}.`;
  return {
    title,
    description,
    ...territoireCantonRobotsMetadata({
      conseillers: page.conseillers.length,
      resultats: page.tours.length > 0,
    }),
    openGraph: openGraph({ title, description, images: [TERRITOIRES_OG_IMAGE] }),
    alternates: { canonical: territoireCantonPath(page.code, page.name) },
  };
}

export default async function CantonPage({ params }: PageProps) {
  const { slug } = await params;
  const page = await load(slug);
  if (!page) notFound();

  const dep = departement(page.departmentCode);
  const partagees = page.communes.filter((c) => c.partagee).length;
  const communes = page.communes.map((c) => ({
    inseeCode: c.inseeCode,
    name: c.name,
    href: territoireCommunePath(c.inseeCode, c.name),
    population: c.partagee
      ? "en partie"
      : c.population === null
        ? null
        : `${formatCount(c.population)} hab.`,
    departement: null,
  }));

  return (
    <>
      <TerritoireBandeau
        titreId="canton-titre"
        filAriane={[
          { label: "Territoires", href: TERRITOIRES_PATH },
          ...(dep ? [{ label: `${dep.name} (${dep.code})`, href: dep.href }] : []),
          { label: `Canton ${deCanton(page.name)}` },
        ]}
        nom={`Canton ${deCanton(page.name)}`}
        code={page.code.slice(page.departmentCode.length)}
        identite={`Canton${dep ? ` · ${dep.name} (${dep.code})` : ""} · code ${page.code}`}
        phrase={phrase(page)}
        faits={faits(page)}
      />

      <div className="territoire-lecture container mx-auto max-w-6xl px-4 py-6 md:py-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 space-y-6">
            <CantonConseillers
              conseillers={page.conseillers}
              registerDate={page.registerDate}
              departement={dep}
            />
            <CantonResultats
              tours={page.tours}
              binomesCount={page.binomesCount}
              partagees={partagees}
              election={page.election}
              source={page.source}
            />
            <SectionCard id="communes" title="Les communes du canton">
              <p className="mb-4 text-sm text-muted-foreground">
                Par ordre alphabétique.
                {partagees > 0 &&
                  " « En partie » : la commune s'étend sur plusieurs cantons, une partie seulement de ses électeurs vote ici."}
              </p>
              <CommunesMembres membres={communes} />
              <LigneSource
                className="mt-4"
                periode="Périmètre de 2021, communes où les binômes du canton ont reçu des voix"
                sources={[
                  page.source,
                  page.population
                    ? {
                        label: `Populations municipales ${page.population.millesime}, ${page.population.producer}`,
                        url: page.population.sourceUrl,
                      }
                    : null,
                ]}
                licence="Licence Ouverte 2.0"
              />
            </SectionCard>
          </div>
          <div className="space-y-4">
            <EchelleTerritoires barreaux={echelleCanton(page.departmentCode)} />
          </div>
        </div>
      </div>
    </>
  );
}
