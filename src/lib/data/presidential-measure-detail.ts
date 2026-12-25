import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import type {
  Chamber,
  MeasureAttribution,
  MeasurePrecision,
  MeasureSourceKind,
  SourceTier,
  ThemeCategory,
} from "@/generated/prisma";
import { db } from "@/lib/db";
import {
  PUBLIC_MEASURE_REVISION_WHERE,
  PUBLIC_PRESIDENTIAL_MEASURE_WHERE,
} from "@/lib/presidentielle/publication";
import { deriveVoteRelation, type VoteRelation } from "@/lib/measures/vote-relation";
import {
  getMeasureParliamentLinks,
  type MeasureParliamentLink,
} from "@/lib/data/measure-parliament-links";
import {
  getMeasureOtherPositions,
  type MeasureOtherPosition,
} from "@/lib/data/measure-other-positions";
import { readEvidenceSnapshot } from "@/lib/measures/evidence-snapshot";
import {
  GENERATED_CONTEXT_DRAFT_ACTION,
  readGeneratedContextClaims,
} from "@/lib/measures/context-provenance";

export type PublicPresidentialMeasureDetail = {
  id: string;
  slug: string;
  electionSlug: string;
  theme: ThemeCategory;
  text: string;
  details: string | null;
  contextClaims: Array<{
    text: string;
    documentUrl: string;
    references: Array<{ unitId: string; page: number | null }>;
  }>;
  precision: MeasurePrecision | null;
  attribution: MeasureAttribution;
  reviewedAt: Date;
  publishedAt: Date;
  /** When the candidate's wording applies. */
  validFrom: Date;
  programEdition: {
    label: string;
    publishedAt: Date;
    documentUrl: string;
  } | null;
  candidate: {
    name: string;
    slug: string;
    photoUrl: string | null;
    blobPhotoUrl: string | null;
    party: string | null;
  };
  subtopics: Array<{
    slug: string;
    label: string;
    description: string;
  }>;
  readerGuides: Array<{
    slug: string;
    label: string;
    definition: string;
    sourceUrl: string;
    sourceLabel: string;
    sourcePublisher: string;
    reviewedAt: Date;
  }>;
  sources: Array<{
    id: string;
    sourceKind: MeasureSourceKind;
    tier: SourceTier;
    url: string;
    page: string | null;
    startAtSeconds: number | null;
    excerpt: string | null;
    publishedAt: Date;
  }>;
  votes: Array<{
    id: string;
    relation: VoteRelation;
    checkedAt: Date;
    institutionScope: Chamber[];
    scrutin: {
      id: string;
      slug: string | null;
      title: string;
      votingDate: Date;
      chamber: Chamber;
      sourceUrl: string | null;
    } | null;
  }>;
  parliamentLinks: MeasureParliamentLink[];
  otherPositions: MeasureOtherPosition[];
  relatedMeasures: Array<{
    slug: string;
    text: string;
    candidateName: string;
    candidateSlug: string;
    party: string | null;
    sharedSubtopics: Array<{ slug: string; label: string }>;
  }>;
};

async function loadPublicPresidentialMeasureDetail(electionId: string, measureSlug: string) {
  const row = await db.measure.findFirst({
    where: {
      slug: measureSlug,
      electionId,
      ...PUBLIC_PRESIDENTIAL_MEASURE_WHERE,
    },
    select: {
      id: true,
      slug: true,
      theme: true,
      attribution: true,
      election: { select: { id: true, slug: true } },
      programEdition: {
        select: {
          label: true,
          publishedAt: true,
          documentUrl: true,
          publicationStatus: true,
        },
      },
      publishedRevisionId: true,
      publishedRevision: {
        select: {
          text: true,
          details: true,
          evidenceSnapshot: true,
          precision: true,
          reviewedAt: true,
          publishedAt: true,
          validFrom: true,
          sources: {
            orderBy: { publishedAt: "asc" },
            select: {
              id: true,
              sourceKind: true,
              tier: true,
              url: true,
              page: true,
              startAtSeconds: true,
              excerpt: true,
              publishedAt: true,
            },
          },
          subtopics: {
            where: { status: "APPROVED", subtopic: { active: true } },
            select: {
              subtopic: { select: { slug: true, label: true, description: true, sortOrder: true } },
            },
            orderBy: { subtopic: { sortOrder: "asc" } },
          },
          readerGuideMentions: {
            where: {
              status: "APPROVED",
              guide: {
                is: {
                  active: true,
                  publicationStatus: "PUBLISHED",
                  reviewedAt: { not: null },
                },
              },
            },
            select: {
              guide: {
                select: {
                  slug: true,
                  label: true,
                  definition: true,
                  sourceUrl: true,
                  sourceLabel: true,
                  sourcePublisher: true,
                  reviewedAt: true,
                },
              },
            },
            orderBy: { guide: { label: "asc" } },
          },
        },
      },
      candidacy: {
        select: {
          id: true,
          candidateName: true,
          party: { select: { name: true, shortName: true } },
          politician: {
            select: {
              id: true,
              slug: true,
              photoUrl: true,
              blobPhotoUrl: true,
            },
          },
        },
      },
      voteLinks: {
        orderBy: { checkedAt: "desc" },
        select: {
          id: true,
          applicableRevisionId: true,
          linkKind: true,
          relation: true,
          checkedAt: true,
          institutionScope: true,
          scrutin: {
            select: {
              id: true,
              slug: true,
              title: true,
              votingDate: true,
              chamber: true,
              sourceUrl: true,
            },
          },
        },
      },
    },
  });
  const revision = row?.publishedRevision;
  const candidate = row?.candidacy;
  if (
    !row ||
    !revision ||
    !row.publishedRevisionId ||
    !revision.reviewedAt ||
    !revision.publishedAt ||
    !candidate?.politician
  ) {
    return null;
  }
  const publishedRevisionId = row.publishedRevisionId;
  const currentSubtopics = revision.subtopics.map(({ subtopic }) => subtopic);
  const currentSubtopicSlugs = new Set(currentSubtopics.map((subtopic) => subtopic.slug));

  const [contextAudit, relatedRows, parliamentLinks, otherPositions] = await Promise.all([
    revision.details === null
      ? Promise.resolve(null)
      : db.auditLog.findFirst({
          where: {
            action: GENERATED_CONTEXT_DRAFT_ACTION,
            entityType: "MeasureRevision",
            entityId: publishedRevisionId,
          },
          orderBy: { createdAt: "desc" },
          select: { changes: true },
        }),
    db.measure.findMany({
      where: {
        id: { not: row.id },
        electionId: row.election.id,
        theme: row.theme,
        ...PUBLIC_PRESIDENTIAL_MEASURE_WHERE,
        ...(currentSubtopics.length > 0
          ? {
              publishedRevision: {
                is: {
                  ...PUBLIC_MEASURE_REVISION_WHERE,
                  subtopics: {
                    some: {
                      status: "APPROVED" as const,
                      subtopic: {
                        active: true,
                        slug: { in: currentSubtopics.map((subtopic) => subtopic.slug) },
                      },
                    },
                  },
                },
              },
            }
          : {}),
      },
      select: {
        slug: true,
        publishedRevision: {
          select: {
            text: true,
            subtopics: {
              where: { status: "APPROVED", subtopic: { active: true } },
              select: { subtopic: { select: { slug: true, label: true } } },
            },
          },
        },
        candidacy: {
          select: {
            id: true,
            candidateName: true,
            party: { select: { name: true, shortName: true } },
            politician: { select: { slug: true } },
          },
        },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 100,
    }),
    getMeasureParliamentLinks(row.id, publishedRevisionId, candidate.politician.id),
    getMeasureOtherPositions(row.id, publishedRevisionId),
  ]);

  const evidence = readEvidenceSnapshot(revision.evidenceSnapshot);
  const contextClaims =
    contextAudit !== null && evidence.status === "VALID"
      ? readGeneratedContextClaims(contextAudit.changes).flatMap((claim) => {
          const references = claim.evidenceUnitIds.flatMap((unitId) => {
            const unit = evidence.snapshot.units.find((candidate) => candidate.unitId === unitId);
            return unit ? [{ unitId, page: unit.page }] : [];
          });
          return references.length > 0
            ? [
                {
                  text: claim.text,
                  documentUrl: evidence.snapshot.documentUrl,
                  references,
                },
              ]
            : [];
        })
      : [];

  // One proposal per other personality keeps this a navigation aid rather than another long list.
  // Alphabetical sorting is explicit and carries no editorial ranking.
  const relatedMeasuresWithCandidacy = relatedRows
    .flatMap((related) => {
      if (!related.publishedRevision || !related.candidacy?.politician) return [];
      return [
        {
          candidacyId: related.candidacy.id,
          slug: related.slug,
          text: related.publishedRevision.text,
          candidateName: related.candidacy.candidateName,
          candidateSlug: related.candidacy.politician.slug,
          party: related.candidacy.party?.shortName ?? related.candidacy.party?.name ?? null,
          sharedSubtopics: related.publishedRevision.subtopics
            .filter(({ subtopic }) => currentSubtopicSlugs.has(subtopic.slug))
            .map(({ subtopic }) => ({ slug: subtopic.slug, label: subtopic.label })),
        },
      ];
    })
    .sort((a, b) => a.candidateName.localeCompare(b.candidateName, "fr"))
    .filter(
      (related, index, all) =>
        all.findIndex((candidate) => candidate.candidateSlug === related.candidateSlug) === index
    )
    .slice(0, 6);

  cacheTag(`measure:${row.id}`, `candidacy-measure-visibility:${candidate.id}`);
  for (const linkedMeasureId of otherPositions.linkedMeasureIds) {
    cacheTag(`measure:${linkedMeasureId}`);
  }
  for (const related of relatedMeasuresWithCandidacy) {
    cacheTag(`candidacy-measure-visibility:${related.candidacyId}`);
  }

  return {
    id: row.id,
    slug: row.slug,
    electionSlug: row.election.slug,
    theme: row.theme,
    text: revision.text,
    details: revision.details,
    contextClaims,
    precision: revision.precision,
    attribution: row.attribution,
    reviewedAt: revision.reviewedAt,
    publishedAt: revision.publishedAt,
    validFrom: revision.validFrom,
    programEdition:
      row.programEdition?.publicationStatus === "PUBLISHED"
        ? {
            label: row.programEdition.label,
            publishedAt: row.programEdition.publishedAt,
            documentUrl: row.programEdition.documentUrl,
          }
        : null,
    candidate: {
      name: candidate.candidateName,
      slug: candidate.politician.slug,
      photoUrl: candidate.politician.photoUrl,
      blobPhotoUrl: candidate.politician.blobPhotoUrl,
      party: candidate.party?.shortName ?? candidate.party?.name ?? null,
    },
    subtopics: currentSubtopics.map(({ slug, label, description }) => ({
      slug,
      label,
      description,
    })),
    readerGuides: revision.readerGuideMentions.flatMap(({ guide }) =>
      guide?.reviewedAt ? [{ ...guide, reviewedAt: guide.reviewedAt }] : []
    ),
    sources: revision.sources,
    parliamentLinks,
    otherPositions: otherPositions.positions,
    votes: row.voteLinks.map((link) => ({
      id: link.id,
      relation: deriveVoteRelation(
        [
          {
            linkKind: link.linkKind,
            applicableRevisionId: link.applicableRevisionId,
            position: link.relation,
          },
        ],
        publishedRevisionId
      ),
      checkedAt: link.checkedAt,
      institutionScope: link.institutionScope,
      scrutin: link.scrutin,
    })),
    relatedMeasures: relatedMeasuresWithCandidacy.map(
      ({ candidacyId: _candidacyId, ...related }) => related
    ),
  };
}

// The per-measure tag keeps publication batches from invalidating all fiches. Removals
// also invalidate related measures shown on other fiches. A missing slug uses the
// election-wide publication tag so a later publication can refresh the cached 404.
async function getCachedPublicPresidentialMeasureDetail(
  electionSlug: string,
  measureSlug: string
): Promise<PublicPresidentialMeasureDetail | null> {
  "use cache";
  cacheLife("synced");
  const election = await db.election.findUnique({
    where: { slug: electionSlug },
    select: { id: true },
  });
  if (!election) return null;
  cacheTag(`election-candidacies:${election.id}`);
  const detail = await loadPublicPresidentialMeasureDetail(election.id, measureSlug);
  if (detail === null) {
    cacheTag(`election-measures:${election.id}`);
  }
  return detail;
}

export const getPublicPresidentialMeasureDetail = cache(getCachedPublicPresidentialMeasureDetail);

export async function getPublicPresidentialMeasureSlugByLegacyId(
  electionSlug: string,
  measureId: string
): Promise<string | null> {
  const row = await db.measure.findFirst({
    where: {
      id: measureId,
      election: { slug: electionSlug },
      ...PUBLIC_PRESIDENTIAL_MEASURE_WHERE,
    },
    select: { slug: true },
  });
  return row?.slug ?? null;
}
