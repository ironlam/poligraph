import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, FolderOpen, Info, Scale, Users } from "lucide-react";
import { ChapterHeading } from "@/components/ui/ChapterHeading";
import { ContextBlock } from "@/components/ui/ContextBlock";
import { BandeauFilAriane, RubriqueBandeau } from "@/components/ui/RubriqueBandeau";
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
      <RubriqueBandeau
        labelledBy="dossier-titre"
        contentClassName={`flex max-w-3xl flex-col gap-2 pt-3 sm:pt-5 ${dossier.summary ? "pb-20 sm:pb-24" : "pb-6 sm:pb-10"}`}
      >
        <BandeauFilAriane
          items={[
            { label: "Affaires", href: "/affaires" },
            { label: "Dossiers communs", href: "/affaires/dossiers" },
            { label: dossier.title },
          ]}
        />
        <p className="flex items-center gap-2 text-sm font-bold text-white/85">
          <FolderOpen aria-hidden="true" className="h-[18px] w-[18px] text-white" />
          Dossier commun · {count} fiches
        </p>
        <h1
          id="dossier-titre"
          className="font-display text-2xl font-extrabold tracking-tight text-balance sm:text-4xl"
        >
          {dossier.title}
        </h1>
      </RubriqueBandeau>

      <div
        className={`relative container mx-auto max-w-3xl px-4 pb-16 ${dossier.summary ? "-mt-14" : "pt-6"}`}
      >
        {dossier.summary && (
          <section
            aria-labelledby="dossier-resume"
            className="mb-6 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
          >
            <h2 id="dossier-resume" className="font-display text-lg font-bold">
              Ce que vise la procédure
            </h2>
            <p className="mt-3 leading-relaxed text-foreground/90">{dossier.summary}</p>
          </section>
        )}

        <div
          role="note"
          className="mb-8 flex gap-3 rounded-xl border border-warning-border bg-warning p-4 text-sm leading-relaxed text-warning-foreground"
        >
          <Scale aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            <strong className="font-bold">Une fiche par personne.</strong> Ce dossier regroupe des
            fiches nées de la même procédure. Il ne dit rien du rôle de chacun : la situation de
            chaque personne, avec ses sources, figure sur sa propre fiche. Toute personne est
            présumée innocente tant qu&apos;elle n&apos;a pas été définitivement condamnée.
          </p>
        </div>

        <section aria-labelledby="fiches-du-dossier" className="mb-10">
          <ChapterHeading icon={Users} id="fiches-du-dossier" title="Les fiches de ce dossier" />
          <p className="mt-2 mb-3 text-sm text-muted-foreground">Par ordre alphabétique.</p>
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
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

        <ContextBlock
          icon={Info}
          title="Qu'est-ce qu'un dossier commun ?"
          titleId="dossier-commun-def"
          className="text-sm"
        >
          <p className="mb-2 text-muted-foreground-strong">
            Nos critères pour rattacher une fiche à un dossier, et pour l&apos;en retirer, sont
            publics.
          </p>
          <div className="flex flex-wrap gap-x-6">
            <Link
              href="/methodologie#dossiers-communs"
              className="inline-flex min-h-11 items-center font-semibold link-inline"
            >
              Lire notre méthodologie
            </Link>
            <ReportLink className="inline-flex min-h-11 items-center font-semibold link-inline" />
          </div>
        </ContextBlock>
      </div>
    </>
  );
}
