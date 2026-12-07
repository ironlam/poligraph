import { ActionLink } from "@/components/ui/ActionLink";
import type { Metadata } from "next";
import { z } from "zod";
import { db } from "@/lib/db";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { CondamnationCard } from "@/components/affairs/CondamnationCard";
import { CondamnationsFilters } from "@/components/affairs/CondamnationsFilters";
import { CondamnationsStatsTable } from "@/components/affairs/CondamnationsStatsTable";
import { CondamnationsPresumptionBanner } from "@/components/affairs/CondamnationsPresumptionBanner";
import { getCondamnations, getCondamnationsStatsByParty } from "@/lib/data/condamnations";
import { getPartiesWithAffairs, getPublicPartyMetadataBySlug } from "@/lib/data/affairs";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { getConvictionOnlyWhere } from "@/lib/affairs/public-filters";
import { buildListTitle, buildDescription, buildCanonical } from "@/lib/seo/condamnations-metadata";
import { CollectionPageJsonLd, AffairItemListJsonLd, DatasetJsonLd } from "@/components/seo/JsonLd";
import { SimplePagination } from "@/components/ui/SimplePagination";
import {
  buildCondamnationListHref,
  CONDAMNATION_SORTS,
  DEFAULT_CONDAMNATION_SORT,
} from "@/lib/affairs/condamnation-list";
import { buildCondamnationCountSummary } from "@/lib/affairs/condamnation-count-summary";
import { SITE_URL } from "@/config/site";
import { openGraph, SEGMENT_IMAGE_FILE } from "@/lib/seo/open-graph";

export const revalidate = 300;

const searchParamsSchema = z.object({
  mandat: z.enum(["depute", "senateur", "gouvernement", "locaux"]).optional(),
  certainty: z.enum(["etabli", "prononcee", "tous"]).default("tous"),
  parti: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  view: z.enum(["list", "stats"]).default("list"),
  page: z.coerce.number().int().min(1).max(100).default(1),
  sort: z.enum(CONDAMNATION_SORTS).catch(DEFAULT_CONDAMNATION_SORT),
});

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function getPartyNameFromSlug(slug?: string): Promise<string | null> {
  if (!slug) return null;
  const p = await getPublicPartyMetadataBySlug(slug);
  return p ? `${p.name} (${p.shortName})` : null;
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const raw = await searchParams;
  const parsed = searchParamsSchema.safeParse(raw);
  const params = parsed.success ? parsed.data : searchParamsSchema.parse({});

  const partyName = await getPartyNameFromSlug(params.parti);

  const [totalDef, totalPro] = await Promise.all([
    // Condamnations pénales de la personne mise en cause, restreintes au statut de chaque compteur.
    db.affair.count({
      where: {
        ...getConvictionOnlyWhere(),
        politician: PUBLIC_POLITICIAN_WHERE,
        status: "CONDAMNATION_DEFINITIVE",
      },
    }),
    db.affair.count({
      where: {
        ...getConvictionOnlyWhere(),
        politician: PUBLIC_POLITICIAN_WHERE,
        status: {
          in: ["CONDAMNATION_PREMIERE_INSTANCE", "APPEL_EN_COURS", "CONDAMNATION_EN_APPEL"],
        },
      },
    }),
  ]);

  const titleBase =
    params.view === "stats"
      ? "Taux de condamnation par parti politique"
      : buildListTitle({
          mandat: params.mandat,
          certainty: params.certainty,
          partyName,
        });

  const title = `${titleBase} | Poligraph`;
  const description = buildDescription({
    mandat: params.mandat,
    certainty: params.certainty,
    view: params.view,
    partyName,
    totalDefinitif: totalDef,
    totalPrononce: totalPro,
  });
  const canonical = buildCanonical({
    mandat: params.mandat,
    certainty: params.certainty,
    partiSlug: partyName ? params.parti : undefined,
    view: params.view,
  });

  return {
    // The root template appends the brand; openGraph and twitter bypass it, so they keep it.
    title: titleBase,
    description,
    alternates: { canonical },
    openGraph: openGraph({ title, description, images: SEGMENT_IMAGE_FILE }),
    twitter: { card: "summary_large_image", title, description },
  };
}

/**
 * Sits after the list, not above the title: on a phone it used to push the first conviction off
 * the first screen of the page that carries most of the site's organic traffic.
 */
function PresidentialAffairsLink() {
  return (
    <aside className="mt-8 rounded-xl border border-primary/25 bg-primary/[0.035] p-4">
      <p className="text-sm text-muted-foreground">
        Consultez aussi les affaires judiciaires documentées des candidats et personnalités suivies
        pour la présidentielle 2027.
      </p>
      <ActionLink href="/elections/presidentielle-2027/affaires-judiciaires" className="mt-2">
        Voir la page présidentielle 2027
      </ActionLink>
    </aside>
  );
}

export default async function CondamnationsPage({ searchParams }: PageProps) {
  const raw = await searchParams;
  const parsed = searchParamsSchema.safeParse(raw);
  const params = parsed.success ? parsed.data : searchParamsSchema.parse({});

  const partyName = await getPartyNameFromSlug(params.parti);
  const parties = await getPartiesWithAffairs();

  const h1 =
    params.view === "stats"
      ? "Taux de condamnation par parti politique"
      : buildListTitle({
          mandat: params.mandat,
          certainty: params.certainty,
          partyName,
        });

  const breadcrumbItems: Array<{ label: string; href?: string }> = [
    { label: "Affaires", href: "/affaires" },
    { label: "Condamnations" },
  ];

  // STATS VIEW
  if (params.view === "stats") {
    const stats = await getCondamnationsStatsByParty(params.mandat);
    return (
      <>
        <DatasetJsonLd
          name="Taux de condamnation par parti politique en France"
          description="Agrégation du nombre et du taux de responsables politiques condamnés définitivement par parti d'appartenance"
          url={`${SITE_URL}/affaires/condamnations?view=stats`}
        />
        <div className="container mx-auto px-4 pt-4 pb-8">
          <Breadcrumb items={breadcrumbItems} />
          <h1 className="text-2xl font-display font-extrabold tracking-tight mb-2 sm:text-3xl">
            {h1}
          </h1>
          <p className="text-muted-foreground mb-4 md:mb-6">
            Répartition des responsables politiques condamnés définitivement selon leur parti
            actuel. Sources vérifiables. Les condamnations encore susceptibles de recours ne sont
            pas comptées dans ce taux.
          </p>
          <CondamnationsFilters
            current={{
              mandat: params.mandat,
              certainty: params.certainty,
              parti: params.parti,
              view: params.view,
            }}
            parties={parties.map((p) => ({
              slug: p.slug as string,
              shortName: p.shortName,
              name: p.name,
            }))}
          />
          <CondamnationsStatsTable rows={stats} currentMandat={params.mandat} />
          <PresidentialAffairsLink />
        </div>
      </>
    );
  }

  // LIST VIEW
  const [listDef, listNonDef] = await Promise.all([
    params.certainty === "prononcee"
      ? Promise.resolve(null)
      : getCondamnations({
          mandat: params.mandat,
          certainty: "etabli",
          partiSlug: params.parti,
          page: params.page,
          sort: params.sort,
        }),
    params.certainty === "etabli"
      ? Promise.resolve(null)
      : getCondamnations({
          mandat: params.mandat,
          certainty: "prononcee",
          partiSlug: params.parti,
          page: params.page,
          sort: params.sort,
        }),
  ]);

  const totalDefinitif = listDef?.total ?? 0;
  const totalPrononce = listNonDef?.total ?? 0;

  // With a party filter, the attribution rule follows the totals and carries the bottom margin.
  let summaryClassName = "text-muted-foreground mb-4 md:mb-6";
  if (partyName) summaryClassName = "text-muted-foreground mb-2";

  const allAffairs = [...(listDef?.affairs ?? []), ...(listNonDef?.affairs ?? [])];

  return (
    <>
      <CollectionPageJsonLd
        name={h1}
        description=""
        url={`${SITE_URL}${buildCanonical({
          mandat: params.mandat,
          certainty: params.certainty,
          partiSlug: params.parti,
          view: "list",
        })}`}
        numberOfItems={totalDefinitif + totalPrononce}
      />
      {allAffairs.length > 0 && (
        <AffairItemListJsonLd
          name={h1}
          items={allAffairs.map((a) => ({
            url: `${SITE_URL}/affaires/${a.slug}`,
            name: a.title,
          }))}
        />
      )}
      <div className="container mx-auto px-4 pt-4 pb-8">
        <Breadcrumb items={breadcrumbItems} />
        <h1 className="text-2xl font-display font-extrabold tracking-tight mb-2 sm:text-3xl">
          {h1}
        </h1>
        <p className={summaryClassName}>
          {buildCondamnationCountSummary({
            totalDefinitif,
            totalPrononce,
            otherPartyDefinitif: listDef?.otherPartyAtTimeTotal,
            otherPartyPrononce: listNonDef?.otherPartyAtTimeTotal,
          })}
        </p>
        {partyName && (
          <p className="text-sm text-muted-foreground mb-4 md:mb-6">
            Cette liste réunit les condamnations de personnes rattachées à ce parti aujourd{"'"}hui
            ou au moment des faits. Le parti de l{"'"}époque est indiqué sur chaque affaire. Voir{" "}
            <a href="/methodologie#rattachement-parti" className="text-primary underline">
              la règle de rattachement
            </a>
            .
          </p>
        )}

        <CondamnationsFilters
          current={{
            mandat: params.mandat,
            certainty: params.certainty,
            parti: params.parti,
            view: params.view,
            sort: params.sort,
          }}
          parties={parties.map((p) => ({
            slug: p.slug as string,
            shortName: p.shortName,
            name: p.name,
          }))}
        />

        <p className="text-xs text-muted-foreground mb-4">
          {params.sort === "recent"
            ? "Par année de décision décroissante, puis par gravité selon la méthodologie de PoliGraph."
            : "Les dates indiquées sont celles des décisions et des faits, lorsqu’elles sont connues."}{" "}
          Les décisions non datées suivent les décisions datées dans le tri chronologique.
        </p>

        {listDef && listDef.affairs.length > 0 && (
          <section aria-labelledby="heading-definitives" className="mb-10">
            <h2 id="heading-definitives" className="text-2xl font-display font-bold mb-4">
              Condamnations définitives
            </h2>
            <div className="space-y-3">
              {listDef.affairs.map((a) => (
                <CondamnationCard
                  key={a.id}
                  affair={a as Parameters<typeof CondamnationCard>[0]["affair"]}
                  definitif
                />
              ))}
            </div>
          </section>
        )}

        {listNonDef && listNonDef.affairs.length > 0 && (
          <section aria-labelledby="heading-non-definitives" className="mb-10">
            <h2 id="heading-non-definitives" className="text-2xl font-display font-bold mb-2">
              Condamnations non définitives
            </h2>
            <CondamnationsPresumptionBanner />
            <div className="space-y-3">
              {listNonDef.affairs.map((a) => (
                <CondamnationCard
                  key={a.id}
                  affair={a as Parameters<typeof CondamnationCard>[0]["affair"]}
                  definitif={false}
                />
              ))}
            </div>
          </section>
        )}

        <SimplePagination
          page={params.page}
          totalPages={Math.max(listDef?.totalPages ?? 1, listNonDef?.totalPages ?? 1)}
          buildUrl={(page) => buildCondamnationListHref({ ...params, page })}
        />

        <PresidentialAffairsLink />

        {/* Methodology footer */}
        <section className="mt-12 border-t border-border pt-6">
          <h2 className="text-xl font-semibold mb-2">Méthodologie</h2>
          <p className="text-sm text-muted-foreground">
            Chaque condamnation listée est documentée avec au moins une source journalistique
            vérifiable ou une décision de justice publiée. Les données proviennent de Wikidata, de
            la presse, de Judilibre et de contributions modérées. Une personne citée peut demander
            correction via{" "}
            <a href="mailto:contact@poligraph.fr" className="text-primary underline">
              contact@poligraph.fr
            </a>
            . Voir la{" "}
            <a href="/sources" className="text-primary underline">
              page Sources
            </a>{" "}
            pour la méthodologie complète et la{" "}
            <a href="/docs/api" className="text-primary underline">
              documentation API
            </a>{" "}
            pour la reproduction des données.
          </p>
        </section>
      </div>
    </>
  );
}
