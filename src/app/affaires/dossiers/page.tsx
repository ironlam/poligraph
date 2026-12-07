import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FolderOpen } from "lucide-react";
import { BandeauFilAriane, RubriqueBandeau } from "@/components/ui/RubriqueBandeau";
import { CollectionPageJsonLd, ItemListJsonLd } from "@/components/seo/JsonLd";
import { SITE_URL } from "@/config/site";
import { getPublicAffairCases } from "@/lib/data/affair-case";
import { isIndexableAffairCaseDirectory } from "@/lib/affairs/affair-case-directory";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";
import { openGraph } from "@/lib/seo/open-graph";

// No searchParams: the page is one static document, purged with every case through the
// "affairs" tag of getPublicAffairCases. Growth plan in AFFAIR_CASE_DIRECTORY_ONE_PAGE_MAX.
export const revalidate = 86400;

const TITLE = "Dossiers communs des affaires judiciaires";
const DESCRIPTION =
  "Les procédures judiciaires qui visent plusieurs responsables politiques, avec la situation propre à chaque personne. Sources vérifiables.";

export async function generateMetadata(): Promise<Metadata> {
  const cases = await getPublicAffairCases();
  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/affaires/dossiers" },
    ...listingRobotsMetadata(!isIndexableAffairCaseDirectory(cases)),
    openGraph: openGraph({ title: `${TITLE} | Poligraph`, description: DESCRIPTION }),
  };
}

export default async function AffairCaseDirectoryPage() {
  const cases = await getPublicAffairCases();
  const url = `${SITE_URL}/affaires/dossiers`;
  const fiches = cases.reduce((sum, c) => sum + c.publicFicheCount, 0);

  return (
    <>
      <CollectionPageJsonLd
        name={TITLE}
        description={DESCRIPTION}
        url={url}
        numberOfItems={cases.length}
      />
      {cases.length > 0 && (
        <ItemListJsonLd
          name={TITLE}
          url={url}
          itemKind="page"
          items={cases.map((c) => ({
            name: c.title,
            url: `${SITE_URL}/affaires/dossiers/${c.slug}`,
          }))}
        />
      )}
      <RubriqueBandeau
        labelledBy="dossiers-titre"
        contentClassName="flex max-w-3xl flex-col gap-2 pt-3 pb-6 sm:pt-5 sm:pb-8"
      >
        <BandeauFilAriane
          items={[{ label: "Affaires", href: "/affaires" }, { label: "Dossiers communs" }]}
        />
        <h1
          id="dossiers-titre"
          className="font-display text-2xl font-extrabold tracking-tight sm:text-4xl"
        >
          Dossiers communs
        </h1>
        <p className="max-w-2xl text-sm text-white/85 sm:text-base">
          Des fiches nées d&apos;une même procédure. Le dossier ne dit rien du rôle de chacun :
          chaque fiche garde sa propre situation, et toute personne est présumée innocente tant
          qu&apos;elle n&apos;a pas été définitivement condamnée.
        </p>
        {cases.length > 0 && (
          <p className="text-sm text-white/85 tabular-nums">
            {cases.length} dossier{cases.length > 1 ? "s" : ""}, {fiches} fiches
          </p>
        )}
      </RubriqueBandeau>

      <div className="container mx-auto max-w-3xl px-4 pt-4 pb-12">
        {cases.length > 0 ? (
          // One light row per case, every link in the server HTML: no pagination, no client
          // filter (the /affaires search already suggests cases by title).
          <ul className="divide-y rounded-2xl border bg-card">
            {cases.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/affaires/dossiers/${c.slug}`}
                  prefetch={false}
                  className="group flex min-h-11 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                >
                  <FolderOpen aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 font-display text-[15px] leading-snug font-bold group-hover:underline">
                    {c.title}
                  </span>
                  <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                    {c.publicFicheCount} fiches
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border bg-card p-6 text-center text-muted-foreground">
            Aucun dossier commun n&apos;est publié pour le moment.
          </p>
        )}
        <p className="mt-4">
          <Link href="/affaires" className="text-sm font-medium link-inline">
            Toutes les affaires judiciaires
          </Link>
        </p>
      </div>
    </>
  );
}
