import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getPrebuiltPoliticianSlugs } from "@/lib/data/politician-static-params";
import { PersonJsonLd } from "@/components/seo/JsonLd";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { ProfileReturnLink } from "@/components/governments/ProfileReturnLink";
import { ParrainagesFiche } from "@/components/parrainages/ParrainagesFiche";
import { SpeakingTimeSection } from "@/components/speaking-time/SpeakingTimeSection";
import { getPoliticianProfile } from "@/lib/data/politician-profile";
import { getOptionalPoliticianPresidentialCandidacy } from "@/lib/data/politician-candidacy";
import { loadParliamentaryPath } from "@/lib/data/politician-parliamentary-path";
import { loadParliamentaryOverview } from "@/lib/data/parliamentary-overview";
import { ParliamentaryOverview } from "@/components/politicians/ParliamentaryOverview";
import { getPoliticianPhotoCredit } from "@/lib/data/politician-photo-credit";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { missingEntityMetadata } from "@/lib/seo/not-found-metadata";
import { PoliticianHeader } from "./_components/PoliticianHeader";
import { PoliticianProfileBody } from "./_components/PoliticianProfileBody";
import {
  buildPoliticianMetadata,
  derivePoliticianPageModel,
  loadPoliticianPage,
} from "./page-data";
import { ShareBar } from "@/components/ui/ShareBar";
import { PoliticianShareSheet } from "@/components/share/PoliticianShareSheet";
import { normalizeImageUrl } from "@/lib/utils";
import { DeepLinkHighlighter } from "@/components/politicians/DeepLinkHighlighter";
import { CandidacyNotice } from "@/components/politicians/CandidacyNotice";
import { isFicheCandidatPublishable } from "@/config/publication-gates";

export const revalidate = 86400; // ISR: 24h backstop; real changes propagate on-demand via revalidateTag

export async function generateStaticParams() {
  return (await getPrebuiltPoliticianSlugs()).map((slug) => ({ slug }));
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  // Same cache entry as the page: one document read serves both.
  const profile = await getPoliticianProfile(slug);

  if (!profile) {
    return missingEntityMetadata("Politicien non trouvé");
  }

  // Both reads are the page's own cache entries: the snippet costs no extra query.
  const candidacy = await getOptionalPoliticianPresidentialCandidacy(profile.identity.id);
  return buildPoliticianMetadata(profile.identity, slug, {
    voteStats: profile.voteStats,
    candidacy,
  });
}

export default async function PoliticianPage({ params }: PageProps) {
  const { slug } = await params;
  // One precomputed document holds the identity, the tab bodies and the vote stats together, so
  // there is no split read left that could find the identity but not the dossier: a missing or
  // non-public person is a 404, never a profile served with an empty dossier.
  const [data, governmentsEnabled] = await Promise.all([
    loadPoliticianPage(slug),
    isFeatureEnabled("gouvernements"),
  ]);

  if (!data) {
    notFound();
  }

  // `presidentialCandidacy` is null unless this person carries a SOURCED presidential candidacy,
  // which is what makes the notice sayable: there is no "we are not sure" state, the block simply
  // does not appear.
  const { profile, presidentialCandidacy } = data;
  const politician = profile.identity;
  const model = derivePoliticianPageModel(politician, profile.dossier, profile.voteStats);

  // Read live, not from the snapshot: the document and its write points stay as they are. People
  // without any parliamentary trace cost no extra read (see loadParliamentaryPath).
  const parliamentaryPath = await loadParliamentaryPath({
    politicianId: politician.id,
    mandates: politician.mandates,
  });
  const [photoCredit, overview] = await Promise.all([
    getPoliticianPhotoCredit(politician.id, politician.slug),
    profile.voteStats
      ? loadParliamentaryOverview({
          politicianId: politician.id,
          mandate: model.currentParliamentaryMandate,
        })
      : null,
  ]);

  const now = new Date();
  // Null only when there is no sourced candidacy, which is the one case the fiche route sends back
  // here. A sourced candidacy without a published programme has a fiche of its own, so the notice
  // points at it and keeps its possessive wording.
  const ficheHref =
    presidentialCandidacy !== null && isFicheCandidatPublishable({ statusSourced: true })
      ? `/elections/${presidentialCandidacy.electionSlug}/candidats/${politician.slug}`
      : null;

  return (
    <>
      <ShareBar data={model.share} />
      {/* JSON-LD Structured Data */}
      <PersonJsonLd {...model.personJsonLd} />
      <div className="container mx-auto px-4 pt-4 pb-8">
        <DeepLinkHighlighter />
        <Breadcrumb
          items={[{ label: "Politiques", href: "/politiques" }, { label: politician.fullName }]}
        />
        <ProfileReturnLink slug={politician.slug} />

        {/* Header */}
        <PoliticianHeader
          politician={politician}
          currentGroup={model.currentGroup}
          mandateLine={model.mandateLine}
          photoCredit={photoCredit}
          share={
            <PoliticianShareSheet
              slug={politician.slug}
              data={model.share}
              fullName={politician.fullName}
              mandateLabel={model.card.mandateLabel}
              partyLabel={politician.currentParty?.name ?? null}
              photoUrl={normalizeImageUrl(politician.blobPhotoUrl ?? politician.photoUrl ?? null)}
              votes={model.card.votes}
              stats={model.card.stats}
            />
          }
        />

        {/* Full width, under the badges, above the tabs, at both widths. Never a badge in the
            party/mandate row: there it would read as a qualification awarded by Poligraph. */}
        {presidentialCandidacy && (
          <div className="mb-8">
            <CandidacyNotice
              candidacy={presidentialCandidacy}
              civility={politician.civility}
              now={now}
              ficheHref={ficheHref}
            />
          </div>
        )}

        {overview && profile.voteStats && (
          <ParliamentaryOverview
            slug={politician.slug}
            chamber={overview.chamber}
            mandateStart={overview.mandateStart}
            stats={profile.voteStats.voteData.stats}
            dissidence={{
              count: profile.voteStats.parliamentaryCard.dissidenceCount,
              total: profile.voteStats.parliamentaryCard.dissidenceTotal,
            }}
            benchmark={overview.benchmark}
            keyTexts={overview.keyTexts}
            isChamberPresident={model.body.isChamberPresident}
          />
        )}

        {/* The tab bodies render from the document already in hand: nothing left to stream. */}
        <PoliticianProfileBody
          {...model.body}
          lastModified={profile.lastModified}
          governmentsEnabled={governmentsEnabled}
          parliamentaryPath={parliamentaryPath}
          interests={profile.interests}
        />

        <SpeakingTimeSection politicianId={politician.id} />

        <ParrainagesFiche parrainages={profile.parrainages} recus={profile.parrainagesRecus} />

        <aside className="mt-12 p-4 rounded-lg border bg-muted/30">
          <p className="text-sm text-muted-foreground">
            Comparez {politician.firstName} {politician.lastName} avec les autres représentants dans{" "}
            <Link
              href={model.stats.url}
              aria-label={model.stats.aria}
              className="text-primary underline underline-offset-2"
              prefetch={false}
            >
              {model.stats.label}
            </Link>
            .
          </p>
        </aside>
      </div>
    </>
  );
}
