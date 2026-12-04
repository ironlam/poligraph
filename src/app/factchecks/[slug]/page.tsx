import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { cacheTag, cacheLife } from "next/cache";
import { db } from "@/lib/db";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { formatDate } from "@/lib/utils";
import { FACTCHECK_RATING_DESCRIPTIONS, FACTCHECK_RATING_LABELS } from "@/config/labels";
import { BreadcrumbJsonLd, FactCheckJsonLd } from "@/components/seo/JsonLd";
import { SourceVerdict } from "@/components/factchecks/SourceVerdict";
import { ScaleRule, VerdictStamp } from "@/components/factchecks/VerdictScale";
import { RubriqueBandeau } from "@/components/ui/RubriqueBandeau";
import { SITE_URL } from "@/config/site";
import { BRAND_RED } from "@/config/brand";
import { ShareBar } from "@/components/ui/ShareBar";
import { FactCheckShareSheet } from "@/components/share/FactCheckShareSheet";
import { getPublicFactCheckWhere, PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { openGraph, SEGMENT_IMAGE_FILE } from "@/lib/seo/open-graph";
import {
  factCheckContextInput,
  getFactCheckContext,
  type FactCheckContext,
} from "@/lib/data/factcheck-context";
import { factCheckRobotsMetadata } from "@/lib/seo/factcheck-robots";
import { factCheckPoliticianPath } from "@/lib/data/factcheck-politician";
import { needsMentionReview } from "@/lib/factchecks/mention-review";
import type { FactCheckPerson } from "@/components/factchecks/FactCheckPeople";
import type { FactCheckSubject } from "@/components/factchecks/FactCheckSubjectLinks";
import { getFactCheckSubjectLinks } from "@/lib/data/factcheck-subject-links";
import { FactCheckChapters } from "@/components/factchecks/context/FactCheckChapters";
import { MethodNote, authorRoleLine } from "@/components/factchecks/context/FactCheckContextBlocks";

export const revalidate = 86400; // ISR: 24h backstop; real changes propagate on-demand via revalidateTag

export async function generateStaticParams() {
  const factChecks = await db.factCheck.findMany({
    where: { ...getPublicFactCheckWhere(), slug: { not: null } },
    select: { slug: true },
    take: 100,
    orderBy: { publishedAt: "desc" },
  });
  return factChecks.filter((fc) => fc.slug !== null).map((fc) => ({ slug: fc.slug! }));
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

async function getFactCheck(slug: string) {
  "use cache";
  cacheTag(`factcheck:${slug}`, "factchecks");
  cacheLife("synced");

  return db.factCheck.findFirst({
    where: { ...getPublicFactCheckWhere(), slug },
    include: {
      mentions: {
        where: { politician: PUBLIC_POLITICIAN_WHERE },
        include: {
          politician: {
            select: {
              slug: true,
              fullName: true,
              civility: true,
              photoUrl: true,
              currentParty: {
                select: { shortName: true, color: true },
              },
            },
          },
        },
      },
    },
  });
}

/** One description for the meta tag and the JSON-LD, so both say the same thing. */
function factCheckDescription(factCheck: {
  verdictRating: keyof typeof FACTCHECK_RATING_LABELS;
  claimant: string | null;
  claimText: string;
}): string {
  const ratingLabel = FACTCHECK_RATING_LABELS[factCheck.verdictRating];
  if (factCheck.claimant) {
    return `${ratingLabel}. ${factCheck.claimant} : « ${factCheck.claimText.slice(0, 120)} »`;
  }
  return `${ratingLabel}. « ${factCheck.claimText.slice(0, 140)} »`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const factCheck = await getFactCheck(slug);

  if (!factCheck) {
    return missingEntityMetadata("Fact-check non trouvé");
  }

  // Same cached call as the page body: the verdict is computed once, in the data layer.
  const context = await getFactCheckContext(factCheckContextInput({ ...factCheck, slug }));

  const ratingLabel = FACTCHECK_RATING_LABELS[factCheck.verdictRating];
  const description = factCheckDescription(factCheck);

  return {
    title: factCheck.title,
    description,
    alternates: { canonical: `/factchecks/${slug}` },
    ...factCheckRobotsMetadata(context.indexable),
    openGraph: openGraph({
      title: `${ratingLabel} : ${factCheck.title}`,
      description,
      type: "article",
      images: SEGMENT_IMAGE_FILE,
    }),
  };
}

/** "L'affirmation est…" read after "La rédaction conclut que". */
function verdictSentence(description: string): string {
  return `La rédaction conclut que ${description.charAt(0).toLowerCase()}${description.slice(1)}`;
}

/**
 * "Propos de X, rôle, parti" under the quote. The resolved author links to their fiche; until the
 * context streams in, and on a page without a single author, the imported claimant name shows.
 */
async function ClaimAttribution({
  context,
  claimant,
}: {
  context: Promise<FactCheckContext>;
  claimant: string | null;
}) {
  const { author } = await context;
  if (!author) return <ClaimantName claimant={claimant} />;
  const role = authorRoleLine(author);
  return (
    <>
      Propos de{" "}
      <Link
        href={`/politiques/${author.slug}`}
        className="relative font-bold text-white underline underline-offset-4 after:absolute after:inset-x-0 after:-inset-y-3 after:content-['']"
      >
        {author.fullName}
      </Link>
      {role && `, ${role}`}
    </>
  );
}

function ClaimantName({ claimant }: { claimant: string | null }) {
  if (!claimant) return null;
  return (
    <>
      Propos de <strong className="font-bold text-white">{claimant}</strong>
    </>
  );
}

export default async function FactCheckDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const factCheck = await getFactCheck(slug);

  if (!factCheck) {
    notFound();
  }

  const ratingLabel = FACTCHECK_RATING_LABELS[factCheck.verdictRating];

  const shareData = {
    title: factCheck.title,
    text: `${factCheck.title} - Verdict : ${ratingLabel}`,
    url: `${SITE_URL}/factchecks/${factCheck.slug}`,
  };

  const toPerson = (m: (typeof factCheck.mentions)[number]): FactCheckPerson => ({
    slug: m.politician.slug,
    fullName: m.politician.fullName,
    partyShortName: m.politician.currentParty?.shortName ?? null,
  });
  const claimants = factCheck.mentions.filter((m) => m.isClaimant).map(toPerson);
  const contextInput = factCheckContextInput({ ...factCheck, slug });
  const author = claimants.find((c) => c.slug === contextInput.authorSlug) ?? null;
  // Without a single author the page stays noindex: the subject block below sends the reader to
  // the person instead, so the people card does not repeat the landing link.
  const hasSingleAuthor = contextInput.authorSlug !== null;
  const subjects = factCheck.mentions
    .filter((m) => !m.isClaimant)
    .map((m) => ({
      ...toPerson(m),
      // Only on a confirmed mention: a last name alone waiting for review links nowhere new.
      landingHref:
        hasSingleAuthor && !needsMentionReview(m)
          ? factCheckPoliticianPath(m.politician.slug)
          : null,
    }));
  // Civility only agrees the "not the author" sentence: it stays out of the JSON-LD people.
  const civilityBySlug = new Map(
    factCheck.mentions.map((m) => [m.politician.slug, m.politician.civility])
  );
  const citedPeople = subjects.map((s) => ({
    ...s,
    civility: civilityBySlug.get(s.slug) ?? null,
  }));

  const subjectLinks: FactCheckSubject[] = [];
  if (!hasSingleAuthor) {
    for (const m of factCheck.mentions) {
      if (m.isClaimant || needsMentionReview(m)) continue;
      const links = await getFactCheckSubjectLinks(m.politicianId, m.politician.slug);
      subjectLinks.push({
        slug: m.politician.slug,
        fullName: m.politician.fullName,
        landingHref: factCheckPoliticianPath(m.politician.slug),
        ...links,
      });
    }
  }

  // Not awaited: the attribution, the chapters and the method note each await it inside their own
  // Suspense boundary, so the quote and the verdict stream first.
  const context = getFactCheckContext(contextInput);
  const sourceName = factCheck.source.trim();

  return (
    <>
      <ShareBar data={shareData} />
      {/* Same three steps as before the redesign: the title stays the last step of the JSON-LD. */}
      <BreadcrumbJsonLd
        items={[
          { name: "Accueil", url: `${SITE_URL}/` },
          { name: "Fact-checks", url: `${SITE_URL}/factchecks` },
          {
            name: factCheck.title,
            url: `${SITE_URL}/factchecks/${factCheck.slug}`,
          },
        ]}
      />
      <FactCheckJsonLd
        slug={slug}
        title={factCheck.title}
        description={factCheckDescription(factCheck)}
        publishedAt={factCheck.publishedAt}
        createdAt={factCheck.createdAt}
        source={factCheck.source}
        sourceUrl={factCheck.sourceUrl}
        author={author}
        people={[...claimants, ...subjects]}
      />

      <RubriqueBandeau
        labelledBy="fc-claim"
        contentClassName="flex max-w-5xl flex-col gap-4 pt-3 pb-20 sm:pt-5 sm:pb-24"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <nav aria-label="Fil d'Ariane" className="text-sm text-white/85">
            <ol className="flex flex-wrap items-center gap-x-2">
              <li className="flex items-center gap-2 max-sm:hidden">
                <Link
                  href="/"
                  className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
                >
                  Accueil
                </Link>
                <span aria-hidden="true">›</span>
              </li>
              <li>
                <Link
                  href="/factchecks"
                  className="inline-flex min-h-11 items-center gap-1 underline-offset-4 hover:underline"
                >
                  <span aria-hidden="true" className="sm:hidden">
                    ‹
                  </span>
                  Fact-checks
                </Link>
              </li>
            </ol>
          </nav>
          <FactCheckShareSheet
            slug={factCheck.slug ?? factCheck.id}
            className="w-auto border-white/30 bg-transparent px-3.5 font-bold text-white hover:bg-white/10 hover:text-white"
            data={shareData}
            card={{
              claimText: factCheck.claimText,
              claimant: factCheck.claimant,
              verdictLabel: ratingLabel,
              source: factCheck.source,
              publishedLabel: formatDate(factCheck.publishedAt),
            }}
          />
        </div>
        <p className="text-sm text-white/85">
          Vérification de <strong className="text-white">{sourceName || "la rédaction"}</strong>,
          publiée le {formatDate(factCheck.publishedAt)}
        </p>
        <blockquote className="relative pl-9 sm:pl-[52px]">
          <span
            aria-hidden="true"
            className="absolute -top-2 left-0 font-display text-[56px] leading-none font-extrabold sm:-top-3.5 sm:text-[84px]"
            style={{ color: BRAND_RED }}
          >
            «
          </span>
          <h1
            id="fc-claim"
            className="font-display text-[24px] leading-tight font-extrabold tracking-tight sm:text-[38px] sm:leading-[1.18]"
          >
            {factCheck.claimText}
          </h1>
          <footer className="mt-3.5 text-[15px] text-white/85 sm:text-base">
            <Suspense fallback={<ClaimantName claimant={factCheck.claimant} />}>
              <ClaimAttribution context={context} claimant={factCheck.claimant} />
            </Suspense>
            {factCheck.claimDate && (
              <>
                {factCheck.claimant || author ? " · " : ""}
                Déclaration du {formatDate(factCheck.claimDate)}
              </>
            )}
          </footer>
        </blockquote>
      </RubriqueBandeau>

      <div className="relative container mx-auto -mt-14 flex max-w-5xl flex-col gap-5 px-4">
        <section
          aria-labelledby="fc-verdict"
          className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="fc-verdict" className="font-display text-lg font-bold">
              Le verdict de la rédaction
            </h2>
            <VerdictStamp rating={factCheck.verdictRating} size="lg" />
          </div>
          <ScaleRule rating={factCheck.verdictRating} size="large" />
          <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4">
            <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-2">
              <p className="text-[15px] leading-relaxed">
                {verdictSentence(FACTCHECK_RATING_DESCRIPTIONS[factCheck.verdictRating])}
              </p>
              <SourceVerdict
                source={factCheck.source}
                verdict={factCheck.verdict}
                ratingLabel={ratingLabel}
              />
            </div>
            <a
              href={factCheck.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Lire la vérification sur ${sourceName || "le site de la rédaction"}, nouvel onglet`}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 max-sm:w-full max-sm:justify-center"
            >
              Lire la vérification sur {sourceName || "le site de la rédaction"}
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </section>

        <Suspense fallback={null}>
          <FactCheckChapters
            context={context}
            factCheckId={factCheck.id}
            slug={slug}
            claimants={claimants}
            subjects={citedPeople}
            subjectLinks={subjectLinks}
          />
        </Suspense>
      </div>

      <Suspense fallback={null}>
        <MethodNote context={context} source={sourceName || "la rédaction citée"} />
      </Suspense>
    </>
  );
}
