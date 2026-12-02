import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { CollectionPageJsonLd, ItemListJsonLd } from "@/components/seo/JsonLd";
import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import { ReportLink } from "@/components/feedback/ReportLink";
import { SITE_URL } from "@/config/site";
import { getPublicAffairCase, getPublicAffairCaseSlugs } from "@/lib/data/affair-case";
import { affairCaseRobotsMetadata } from "@/lib/seo/affair-case-robots";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { openGraph } from "@/lib/seo/open-graph";

export const revalidate = 86400; // ISR backstop; member changes purge the page via the "affairs" tag

export async function generateStaticParams() {
  return (await getPublicAffairCaseSlugs()).map((slug) => ({ slug }));
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

function describe(title: string, summary: string | null, count: number): string {
  if (summary) return summary.length > 160 ? `${summary.slice(0, 157).trimEnd()}…` : summary;
  return `Les ${count} fiches de Poligraph rattachées à la procédure « ${title} ».`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const dossier = await getPublicAffairCase(slug);
  if (!dossier) return missingEntityMetadata("Dossier non trouvé");

  const description = describe(dossier.title, dossier.summary, dossier.members.length);
  return {
    title: dossier.title,
    description,
    alternates: { canonical: `/affaires/dossiers/${dossier.slug}` },
    ...affairCaseRobotsMetadata(dossier.indexable),
    openGraph: openGraph({ title: dossier.title, description }),
  };
}

export default async function AffairCasePage({ params }: PageProps) {
  const { slug } = await params;
  const dossier = await getPublicAffairCase(slug);
  if (!dossier) notFound();

  const count = dossier.members.length;
  const url = `${SITE_URL}/affaires/dossiers/${dossier.slug}`;

  return (
    <>
      <CollectionPageJsonLd
        name={dossier.title}
        description={describe(dossier.title, dossier.summary, count)}
        url={url}
        numberOfItems={count}
        dateModified={dossier.modifiedAt.toISOString()}
      />
      <ItemListJsonLd
        name={`Fiches du dossier : ${dossier.title}`}
        url={url}
        itemKind="page"
        items={dossier.members.map((m) => ({
          name: m.fullName,
          url: `${SITE_URL}/affaires/${m.slug}`,
        }))}
      />
      <Breadcrumb items={[{ label: "Affaires", href: "/affaires" }, { label: dossier.title }]} />

      <div className="container mx-auto max-w-3xl px-4 pb-16">
        <header className="mb-6">
          <p className="mb-2 text-sm font-semibold text-muted-foreground">
            Dossier commun · {count} fiches
          </p>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-balance sm:text-3xl">
            {dossier.title}
          </h1>
          {dossier.summary && (
            <p className="mt-4 leading-relaxed text-foreground/90">{dossier.summary}</p>
          )}
        </header>

        <div
          role="note"
          className="mb-8 rounded-lg border border-border bg-muted/50 p-4 text-sm leading-relaxed"
        >
          <p className="mb-1 font-semibold">Une fiche par personne</p>
          <p className="text-muted-foreground">
            Ce dossier regroupe des fiches nées de la même procédure. Il ne dit rien du rôle de
            chacun : la situation de chaque personne, avec ses sources, figure sur sa propre fiche.
            Toute personne est présumée innocente tant qu&apos;elle n&apos;a pas été définitivement
            condamnée.
          </p>
        </div>

        <section aria-labelledby="fiches-du-dossier" className="mb-10">
          <h2 id="fiches-du-dossier" className="font-display text-xl font-bold">
            Les fiches de ce dossier
          </h2>
          <p className="mb-3 text-sm text-muted-foreground">Par ordre alphabétique.</p>
          <ul className="divide-y rounded-lg border bg-card">
            {dossier.members.map((m) => (
              <li key={m.id}>
                <Link
                  href={`/affaires/${m.slug}`}
                  prefetch={false}
                  className="group flex min-h-11 items-center gap-3 px-3 py-3 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary motion-reduce:transition-none"
                >
                  <span aria-hidden="true" className="shrink-0">
                    <PoliticianAvatar
                      photoUrl={m.photoUrl}
                      blobPhotoUrl={m.blobPhotoUrl}
                      fullName={m.fullName}
                      size="sm"
                    />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                    <span className="font-semibold group-hover:underline">{m.fullName}</span>
                    <span className="self-start rounded-md border bg-muted px-2 py-0.5 text-xs leading-snug text-foreground sm:self-auto sm:text-right">
                      {m.situation}
                    </span>
                  </span>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <aside aria-labelledby="dossier-commun-def" className="rounded-lg border p-4 text-sm">
          <h2 id="dossier-commun-def" className="mb-1 font-semibold">
            Qu&apos;est-ce qu&apos;un dossier commun ?
          </h2>
          <p className="mb-2 text-muted-foreground">
            Nos critères pour rattacher une fiche à un dossier, et pour l&apos;en retirer, sont
            publics.
          </p>
          <div className="flex flex-wrap gap-x-6">
            <Link
              href="/methodologie#dossiers-communs"
              className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
            >
              Lire notre méthodologie
            </Link>
            <ReportLink className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline" />
          </div>
        </aside>
      </div>
    </>
  );
}
