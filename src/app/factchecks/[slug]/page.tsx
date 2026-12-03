import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { cacheTag, cacheLife } from "next/cache";
import { db } from "@/lib/db";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";
import { FACTCHECK_RATING_LABELS, FACTCHECK_RATING_COLORS } from "@/config/labels";
import { FactCheckJsonLd } from "@/components/seo/JsonLd";
import { SourceVerdict } from "@/components/factchecks/SourceVerdict";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { SITE_URL } from "@/config/site";
import { ShareBar } from "@/components/ui/ShareBar";
import { FactCheckShareSheet } from "@/components/share/FactCheckShareSheet";
import { getPublicFactCheckWhere, PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { openGraph, SEGMENT_IMAGE_FILE } from "@/lib/seo/open-graph";
import { factCheckContextInput, getFactCheckContext } from "@/lib/data/factcheck-context";
import { factCheckRobotsMetadata } from "@/lib/seo/factcheck-robots";
import { factCheckPoliticianPath } from "@/lib/data/factcheck-politician";
import { needsMentionReview } from "@/lib/factchecks/mention-review";
import { FinancialContextBlock } from "@/components/factchecks/FinancialContextBlock";
import { FactCheckPeople, type FactCheckPerson } from "@/components/factchecks/FactCheckPeople";
import {
  FactCheckSubjectLinks,
  type FactCheckSubject,
} from "@/components/factchecks/FactCheckSubjectLinks";
import { getFactCheckSubjectLinks } from "@/lib/data/factcheck-subject-links";
import {
  AuthorBlock,
  CandidacyBlock,
  ClaimDayBlock,
  MethodNote,
  PartyBlock,
  RecordBlock,
  ThemeVotesBlock,
  ProgrammeThemeBlock,
} from "@/components/factchecks/context/FactCheckContextBlocks";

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

export default async function FactCheckDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const factCheck = await getFactCheck(slug);

  if (!factCheck) {
    notFound();
  }

  const ratingLabel = FACTCHECK_RATING_LABELS[factCheck.verdictRating];
  const ratingColor = FACTCHECK_RATING_COLORS[factCheck.verdictRating];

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

  // Awaited here rather than streamed: the block sits above the source link, and streaming it in
  // would push that link down after first paint.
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

  // Not awaited: each block awaits it inside its own Suspense boundary, so the header streams first.
  const context = getFactCheckContext(contextInput);

  return (
    <>
      <ShareBar data={shareData} />
      <div className="container mx-auto px-4 pt-4 pb-8 max-w-3xl">
        <Breadcrumb
          items={[
            { label: "Fact-checks", href: "/factchecks" },
            // The href only feeds the BreadcrumbList JSON-LD: the last step renders as plain text.
            { label: factCheck.title, href: `/factchecks/${factCheck.slug}` },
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

        {/* Source */}
        <p className="text-sm text-muted-foreground mb-4">{factCheck.source}</p>

        {/* Title */}
        <h1 className="text-2xl font-display font-extrabold tracking-tight mb-2">
          {factCheck.title}
        </h1>

        {/* Date */}
        <p className="text-sm text-muted-foreground mb-4">
          Publié le {formatDate(factCheck.publishedAt)}
        </p>
        <FactCheckShareSheet
          slug={factCheck.slug ?? factCheck.id}
          className="mb-6"
          data={shareData}
          card={{
            claimText: factCheck.claimText,
            claimant: factCheck.claimant,
            verdictLabel: ratingLabel,
            source: factCheck.source,
            publishedLabel: formatDate(factCheck.publishedAt),
          }}
        />

        {/* Claim card */}
        <Card className="mb-6">
          <CardHeader>
            <h2 className="text-sm font-semibold">Déclaration vérifiée</h2>
          </CardHeader>
          <CardContent>
            <blockquote className="border-l-4 border-muted-foreground/30 pl-4 italic text-muted-foreground">
              {factCheck.claimant && (
                <span className="font-medium not-italic text-foreground">
                  {factCheck.claimant} :{" "}
                </span>
              )}
              &laquo;&nbsp;{factCheck.claimText}&nbsp;&raquo;
            </blockquote>
            {factCheck.claimDate && (
              <p className="text-xs text-muted-foreground mt-2">
                Déclaration du {formatDate(factCheck.claimDate)}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Verdict card */}
        <Card className="mb-6">
          <CardHeader>
            <h2 className="text-sm font-semibold">Verdict</h2>
          </CardHeader>
          <CardContent>
            <Badge className={`text-base px-4 py-1.5 ${ratingColor}`}>{ratingLabel}</Badge>
            <SourceVerdict source={factCheck.source} verdict={factCheck.verdict} />
          </CardContent>
        </Card>

        {/* Politicians, split by role */}
        {(claimants.length > 0 || subjects.length > 0) && (
          <Card className="mb-6">
            <CardContent className="pt-6 space-y-4">
              <FactCheckPeople people={claimants} variant="claimant" />
              <FactCheckPeople people={subjects} variant="subject" />
            </CardContent>
          </Card>
        )}

        <FactCheckSubjectLinks subjects={subjectLinks} />

        {/* Source link */}
        <div className="flex justify-center">
          <a
            href={factCheck.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            Lire l&apos;article original sur {factCheck.source} →
          </a>
        </div>

        {/* Human-selected financial references never feed metadata or the indexation verdict. */}
        <Suspense fallback={null}>
          <FinancialContextBlock factCheckId={factCheck.id} slug={slug} />
        </Suspense>

        {/* Context blocks: each renders nothing when it has no data */}
        <div className="mt-8">
          <Suspense fallback={null}>
            <AuthorBlock context={context} />
          </Suspense>
          <Suspense fallback={null}>
            <RecordBlock context={context} />
          </Suspense>
          <Suspense fallback={null}>
            <CandidacyBlock context={context} />
          </Suspense>
          <Suspense fallback={null}>
            <ClaimDayBlock context={context} />
          </Suspense>
          <Suspense fallback={null}>
            <ThemeVotesBlock context={context} />
          </Suspense>
          <Suspense fallback={null}>
            <ProgrammeThemeBlock context={context} />
          </Suspense>
          <Suspense fallback={null}>
            <PartyBlock context={context} />
          </Suspense>
        </div>

        <Suspense fallback={null}>
          <MethodNote context={context} source={factCheck.source} />
        </Suspense>
      </div>
    </>
  );
}
