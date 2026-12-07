import { MEASURE_READER_GUIDES } from "@/config/measure-reader-guides";
import { db } from "@/lib/db";
import { PUBLIC_PRESIDENTIAL_MEASURE_WHERE } from "@/lib/presidentielle/publication";
import { syncSearchDocument, syncSearchDocuments } from "@/lib/measures/search-sync";
import { invalidateMeasureTags } from "@/lib/measures/cache";
import { MeasureValidationError } from "@/lib/measures/errors";
import {
  normalizeReaderGuideTerm,
  READER_GUIDE_DETECTOR_VERSION,
  type ReaderGuideDetection,
} from "@/lib/measures/reader-guide-detection";
import { detectReaderGuideTerms } from "@/services/measures/reader-guide-detection";
import { isOfficialInstitutionUrl } from "@/lib/measures/reader-guide-source";
import { lockMeasure, lockMeasureCandidacy } from "@/lib/measures/lock";
import { Prisma } from "@/generated/prisma";

type GuideMatch = {
  id: string;
  slug: string;
  label: string;
  aliases: string[];
  publicationStatus: string;
};

export type ReaderGuideProposal = ReaderGuideDetection & {
  normalizedTerm: string;
  guideId: string | null;
  guideSlug: string | null;
  guideLabel: string | null;
};

export type ReaderGuideAuditMetadata = {
  ipAddress?: string;
  userAgent?: string;
};

const PROGRAM_SOURCE_KINDS = [
  "PROGRAMME_PARTI",
  "PROGRAMME_CANDIDAT",
  "PROPOSITIONS_CANDIDAT",
] as const;

// Matches on the term actually found in the text, never on the model's canonical label: a generic
// word the model maps to a guide's label (« pénibilité » to the C2P) would otherwise attach that
// guide. Finalization resolves the same way, by term, label or alias only.
function findGuide(term: string, guides: GuideMatch[]): GuideMatch | null {
  const normalizedTerm = normalizeReaderGuideTerm(term);
  return (
    guides.find((guide) =>
      [guide.label, ...guide.aliases].some(
        (alias) => normalizeReaderGuideTerm(alias) === normalizedTerm
      )
    ) ?? null
  );
}

export async function syncReaderGuideCatalog(actor = "system"): Promise<{
  created: number;
  updated: number;
  preserved: number;
}> {
  let created = 0;
  let updated = 0;
  let preserved = 0;
  for (const definition of MEASURE_READER_GUIDES) {
    const outcome = await db.$transaction(async (tx) => {
      const existing = await tx.measureReaderGuide.findUnique({
        where: { slug: definition.slug },
        select: { id: true, publicationStatus: true },
      });
      if (!existing) {
        // `page` is presentation read from the catalogue by slug: the base has no column for it.
        const { page: _page, ...fields } = definition;
        const guide = await tx.measureReaderGuide.create({
          data: {
            ...fields,
            aliases: [...definition.aliases],
            sourceKind: "OFFICIAL_INSTITUTION",
            publicationStatus: "DRAFT",
          },
        });
        await tx.auditLog.create({
          data: {
            action: "CREATE_READER_GUIDE_DRAFT",
            entityType: "MeasureReaderGuide",
            entityId: guide.id,
            changes: { slug: definition.slug, catalog: true },
            userId: actor,
          },
        });
        return "created" as const;
      }
      if (existing.publicationStatus !== "DRAFT") return "preserved" as const;
      const changed = await tx.measureReaderGuide.updateMany({
        where: { id: existing.id, publicationStatus: "DRAFT" },
        data: {
          label: definition.label,
          definition: definition.definition,
          aliases: [...definition.aliases],
          sourceUrl: definition.sourceUrl,
          sourceLabel: definition.sourceLabel,
          sourcePublisher: definition.sourcePublisher,
          sourceKind: "OFFICIAL_INSTITUTION",
        },
      });
      if (changed.count !== 1) return "preserved" as const;
      await tx.auditLog.create({
        data: {
          action: "SYNC_READER_GUIDE_DRAFT",
          entityType: "MeasureReaderGuide",
          entityId: existing.id,
          changes: { slug: definition.slug, catalog: true },
          userId: actor,
        },
      });
      return "updated" as const;
    });
    if (outcome === "created") created += 1;
    if (outcome === "updated") updated += 1;
    if (outcome === "preserved") preserved += 1;
  }
  return { created, updated, preserved };
}

export async function detectReaderGuidesForRevision(revisionId: string): Promise<{
  revisionId: string;
  measureId: string;
  electionId: string;
  proposals: ReaderGuideProposal[];
}> {
  const [revision, guides] = await Promise.all([
    db.measureRevision.findUnique({
      where: { id: revisionId },
      select: {
        text: true,
        details: true,
        measure: { select: { id: true, electionId: true } },
      },
    }),
    db.measureReaderGuide.findMany({
      where: { active: true, publicationStatus: { in: ["DRAFT", "PUBLISHED"] } },
      select: { id: true, slug: true, label: true, aliases: true, publicationStatus: true },
      orderBy: { label: "asc" },
    }),
  ]);
  if (!revision) throw new MeasureValidationError("Révision introuvable");
  const detections = await detectReaderGuideTerms({
    text: revision.text,
    details: revision.details,
    knownLabels: guides.flatMap((guide) => [guide.label, ...guide.aliases]),
  });
  return {
    revisionId,
    measureId: revision.measure.id,
    electionId: revision.measure.electionId,
    proposals: detections.map((detection) => {
      const guide = findGuide(detection.term, guides);
      return {
        ...detection,
        normalizedTerm: normalizeReaderGuideTerm(detection.term),
        guideId: guide?.id ?? null,
        guideSlug: guide?.slug ?? null,
        guideLabel: guide?.label ?? null,
      };
    }),
  };
}

export async function proposeReaderGuidesForRevision(
  revisionId: string,
  actor = "system",
  auditMetadata: ReaderGuideAuditMetadata = {}
): Promise<{ created: number; proposals: ReaderGuideProposal[] }> {
  const detection = await detectReaderGuidesForRevision(revisionId);
  const created = await db.$transaction(async (tx) => {
    let count = 0;
    for (const proposal of detection.proposals) {
      const data = {
        guideId: proposal.guideId,
        term: proposal.term,
        evidenceSpan: proposal.evidenceSpan,
        reason: proposal.reason,
        confidence: proposal.confidence,
        detectorVersion: READER_GUIDE_DETECTOR_VERSION,
      };
      const refreshed = await tx.measureRevisionReaderGuide.updateMany({
        where: {
          revisionId,
          normalizedTerm: proposal.normalizedTerm,
          status: "SUGGESTED",
          method: "AI_ASSISTED",
          detectorVersion: { not: READER_GUIDE_DETECTOR_VERSION },
        },
        data,
      });
      if (refreshed.count > 0) continue;
      const result = await tx.measureRevisionReaderGuide.createMany({
        data: [
          {
            revisionId,
            normalizedTerm: proposal.normalizedTerm,
            ...data,
            status: "SUGGESTED",
            method: "AI_ASSISTED",
          },
        ],
        skipDuplicates: true,
      });
      count += result.count;
    }
    const retainedTerms = detection.proposals.map(({ normalizedTerm }) => normalizedTerm);
    const removed = await tx.measureRevisionReaderGuide.deleteMany({
      where: {
        revisionId,
        status: "SUGGESTED",
        method: "AI_ASSISTED",
        detectorVersion: { not: READER_GUIDE_DETECTOR_VERSION },
        ...(retainedTerms.length > 0 ? { normalizedTerm: { notIn: retainedTerms } } : {}),
      },
    });
    await tx.measureReaderGuideDetectionRun.upsert({
      where: {
        revisionId_detectorVersion: {
          revisionId,
          detectorVersion: READER_GUIDE_DETECTOR_VERSION,
        },
      },
      create: {
        revisionId,
        detectorVersion: READER_GUIDE_DETECTOR_VERSION,
        resultCount: detection.proposals.length,
      },
      update: {
        resultCount: detection.proposals.length,
        completedAt: new Date(),
      },
    });
    await tx.auditLog.create({
      data: {
        action: "PROPOSE_READER_GUIDES",
        entityType: "MeasureRevision",
        entityId: revisionId,
        changes: {
          detectorVersion: READER_GUIDE_DETECTOR_VERSION,
          created: count,
          supersededSuggestionsRemoved: removed.count,
          proposals: detection.proposals.map((proposal) => ({
            term: proposal.term,
            normalizedTerm: proposal.normalizedTerm,
            guideSlug: proposal.guideSlug,
            reason: proposal.reason,
            confidence: proposal.confidence,
          })),
        },
        userId: actor,
        ...auditMetadata,
      },
    });
    return count;
  });
  return { created, proposals: detection.proposals };
}

export async function reviewReaderGuideMention(input: {
  mentionId: string;
  guideId?: string;
  expectedPublicRevisionId?: string;
  status: "APPROVED" | "REJECTED";
  reviewedBy: string;
  invalidateCache?: boolean;
  ipAddress?: string;
  userAgent?: string;
}): Promise<void> {
  let measure: { id: string; electionId: string };
  try {
    measure = await db.$transaction(async (tx) => {
      const locatedMention = await tx.measureRevisionReaderGuide.findUnique({
        where: { id: input.mentionId },
        select: { revision: { select: { measure: { select: { id: true } } } } },
      });
      if (!locatedMention) {
        throw new MeasureValidationError("Cette proposition a déjà été traitée");
      }
      // Publication, withdrawal and editorial review share the Measure row lock. Once acquired,
      // the public revision cannot change until this approval and its search sync have committed.
      await lockMeasure(tx, locatedMention.revision.measure.id);
      const mention = await tx.measureRevisionReaderGuide.findUnique({
        where: { id: input.mentionId },
        select: {
          status: true,
          guideId: true,
          revisionId: true,
          revision: {
            select: { measure: { select: { id: true, electionId: true, candidacyId: true } } },
          },
        },
      });
      if (!mention || mention.status !== "SUGGESTED") {
        throw new MeasureValidationError("Cette proposition a déjà été traitée");
      }
      if (mention.revision.measure.candidacyId) {
        await lockMeasureCandidacy(tx, mention.revision.measure.candidacyId);
      }
      const guideId = input.guideId ?? mention.guideId;
      if (input.status === "APPROVED") {
        if (input.expectedPublicRevisionId) {
          const reviewedMeasure = await tx.measure.findFirst({
            where: {
              ...PUBLIC_PRESIDENTIAL_MEASURE_WHERE,
              id: mention.revision.measure.id,
              publishedRevisionId: input.expectedPublicRevisionId,
            },
            select: { id: true },
          });
          if (mention.revisionId !== input.expectedPublicRevisionId || reviewedMeasure === null) {
            throw new MeasureValidationError(
              "La mesure ou sa révision publique a changé depuis la relecture du lot"
            );
          }
        }
        if (!guideId) throw new MeasureValidationError("Choisissez un repère avant de valider");
        const guide = await tx.measureReaderGuide.findUnique({
          where: { id: guideId },
          select: { publicationStatus: true, active: true },
        });
        if (!guide || !guide.active || guide.publicationStatus !== "PUBLISHED") {
          throw new MeasureValidationError("Le repère doit être publié avant son rattachement");
        }
        const duplicate = await tx.measureRevisionReaderGuide.findFirst({
          where: {
            id: { not: input.mentionId },
            revisionId: mention.revisionId,
            guideId,
            status: "APPROVED",
          },
          select: { id: true },
        });
        if (duplicate)
          throw new MeasureValidationError("Ce repère est déjà validé pour la révision");
      }
      const updated = await tx.measureRevisionReaderGuide.updateMany({
        where: { id: input.mentionId, status: "SUGGESTED" },
        data: {
          guideId: guideId ?? null,
          status: input.status,
          reviewedAt: new Date(),
          reviewedBy: input.reviewedBy,
        },
      });
      if (updated.count !== 1)
        throw new MeasureValidationError("Cette proposition a déjà été traitée");
      await tx.auditLog.create({
        data: {
          action: "REVIEW_READER_GUIDE_MENTION",
          entityType: "MeasureRevisionReaderGuide",
          entityId: input.mentionId,
          changes: { status: input.status, guideId: guideId ?? null },
          userId: input.reviewedBy,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
        },
      });
      await syncSearchDocument(tx, mention.revision.measure.id);
      return mention.revision.measure;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new MeasureValidationError("Ce repère est déjà validé pour la révision");
    }
    throw error;
  }
  if (input.invalidateCache !== false) invalidateMeasureTags(measure.id, measure.electionId);
}

export type ReaderGuideDraftInput = {
  id?: string;
  slug: string;
  label: string;
  definition: string;
  aliases: string[];
  sourceKind: "OFFICIAL_INSTITUTION" | "PROGRAM_SOURCE";
  sourceUrl: string;
  sourceLabel: string;
  sourcePublisher: string;
  sourceRevisionId?: string | null;
};

async function validateReaderGuideDraft(input: ReaderGuideDraftInput): Promise<void> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) {
    throw new MeasureValidationError("Le slug doit contenir uniquement des minuscules et tirets");
  }
  if (input.label.trim().length < 3 || input.definition.trim().length < 40) {
    throw new MeasureValidationError("Le libellé ou la définition est trop court");
  }
  if (input.sourceKind === "OFFICIAL_INSTITUTION") {
    if (!isOfficialInstitutionUrl(input.sourceUrl)) {
      throw new MeasureValidationError("La source doit être une page institutionnelle officielle");
    }
    return;
  }
  if (!input.sourceRevisionId) {
    throw new MeasureValidationError("Une source de programme doit être rattachée à une révision");
  }
  const source = await db.measureSource.findFirst({
    where: {
      measureRevisionId: input.sourceRevisionId,
      url: input.sourceUrl,
      tier: "PRIMARY",
      sourceKind: { in: [...PROGRAM_SOURCE_KINDS] },
    },
    select: { id: true },
  });
  if (!source)
    throw new MeasureValidationError("Cette URL ne fait pas partie des sources de la révision");
}

export async function saveReaderGuideDraft(
  input: ReaderGuideDraftInput,
  actor: string,
  auditMetadata: ReaderGuideAuditMetadata = {}
): Promise<string> {
  await validateReaderGuideDraft(input);
  const data = {
    slug: input.slug.trim(),
    label: input.label.trim(),
    definition: input.definition.trim(),
    aliases: [...new Set(input.aliases.map((alias) => alias.trim()).filter(Boolean))],
    sourceKind: input.sourceKind,
    sourceUrl: input.sourceUrl.trim(),
    sourceLabel: input.sourceLabel.trim(),
    sourcePublisher: input.sourcePublisher.trim(),
    sourceRevisionId: input.sourceRevisionId ?? null,
  };
  return db.$transaction(async (tx) => {
    if (input.id) {
      const existing = await tx.measureReaderGuide.findUnique({
        where: { id: input.id },
        select: { publicationStatus: true },
      });
      if (!existing || existing.publicationStatus !== "DRAFT") {
        throw new MeasureValidationError("Seul un brouillon peut être modifié");
      }
      const changed = await tx.measureReaderGuide.updateMany({
        where: { id: input.id, publicationStatus: "DRAFT" },
        data,
      });
      if (changed.count !== 1) {
        throw new MeasureValidationError("Ce brouillon a été publié pendant sa modification");
      }
      await tx.auditLog.create({
        data: {
          action: "UPDATE_READER_GUIDE_DRAFT",
          entityType: "MeasureReaderGuide",
          entityId: input.id,
          changes: data,
          userId: actor,
          ...auditMetadata,
        },
      });
      return input.id;
    }
    const created = await tx.measureReaderGuide.create({
      data: { ...data, publicationStatus: "DRAFT" },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        action: "CREATE_READER_GUIDE_DRAFT",
        entityType: "MeasureReaderGuide",
        entityId: created.id,
        changes: data,
        userId: actor,
        ...auditMetadata,
      },
    });
    return created.id;
  });
}

export type ReaderGuidePublishSnapshot = {
  slug: string;
  label: string;
  definition: string;
  aliases: string[];
  sourceKind: "OFFICIAL_INSTITUTION" | "PROGRAM_SOURCE";
  sourceUrl: string;
  sourceLabel: string;
  sourcePublisher: string;
  sourceRevisionId: string | null;
};

export async function publishReaderGuide(
  guideId: string,
  actor: string,
  auditMetadata: ReaderGuideAuditMetadata = {},
  expectedDraft?: ReaderGuidePublishSnapshot
): Promise<void> {
  await db.$transaction(async (tx) => {
    const guide = await tx.measureReaderGuide.findUnique({ where: { id: guideId } });
    if (!guide || guide.publicationStatus !== "DRAFT") {
      throw new MeasureValidationError("Ce repère n'est pas un brouillon publiable");
    }
    if (!guide.sourceLabel.trim() || !guide.sourcePublisher.trim() || !guide.definition.trim()) {
      throw new MeasureValidationError("Le repère ou sa source est incomplet");
    }
    if (guide.sourceKind === "OFFICIAL_INSTITUTION" && !isOfficialInstitutionUrl(guide.sourceUrl)) {
      throw new MeasureValidationError("La source institutionnelle n'est pas valide");
    }
    if (guide.sourceKind === "PROGRAM_SOURCE") {
      if (!guide.sourceRevisionId) {
        throw new MeasureValidationError("La source de programme n'est pas rattachée");
      }
      const source = await tx.measureSource.findFirst({
        where: {
          measureRevisionId: guide.sourceRevisionId,
          url: guide.sourceUrl,
          tier: "PRIMARY",
          sourceKind: { in: [...PROGRAM_SOURCE_KINDS] },
        },
        select: { id: true },
      });
      if (!source) throw new MeasureValidationError("La source de programme n'est plus valide");
    }
    const publicationData = {
      publicationStatus: "PUBLISHED" as const,
      reviewedAt: new Date(),
      reviewedBy: actor,
    };
    if (expectedDraft) {
      const published = await tx.measureReaderGuide.updateMany({
        where: {
          id: guideId,
          publicationStatus: "DRAFT",
          slug: expectedDraft.slug,
          label: expectedDraft.label,
          definition: expectedDraft.definition,
          aliases: { equals: expectedDraft.aliases },
          sourceKind: expectedDraft.sourceKind,
          sourceUrl: expectedDraft.sourceUrl,
          sourceLabel: expectedDraft.sourceLabel,
          sourcePublisher: expectedDraft.sourcePublisher,
          sourceRevisionId: expectedDraft.sourceRevisionId,
        },
        data: publicationData,
      });
      if (published.count !== 1) {
        throw new MeasureValidationError("Le repère a changé depuis la relecture du lot");
      }
    } else {
      await tx.measureReaderGuide.update({ where: { id: guideId }, data: publicationData });
    }
    await tx.auditLog.create({
      data: {
        action: "PUBLISH_READER_GUIDE",
        entityType: "MeasureReaderGuide",
        entityId: guideId,
        changes: { publicationStatus: "PUBLISHED" },
        userId: actor,
        ...auditMetadata,
      },
    });
  });
}

export async function deactivateReaderGuide(
  guideId: string,
  actor: string,
  auditMetadata: ReaderGuideAuditMetadata = {}
): Promise<number> {
  const measures = await db.$transaction(async (tx) => {
    const guide = await tx.measureReaderGuide.findUnique({
      where: { id: guideId },
      select: { active: true, publicationStatus: true },
    });
    if (!guide || guide.publicationStatus !== "PUBLISHED") {
      throw new MeasureValidationError("Ce repère n'est pas publié");
    }
    if (guide.active) {
      await tx.measureReaderGuide.update({ where: { id: guideId }, data: { active: false } });
      await tx.auditLog.create({
        data: {
          action: "DEACTIVATE_READER_GUIDE",
          entityType: "MeasureReaderGuide",
          entityId: guideId,
          changes: { active: false },
          userId: actor,
          ...auditMetadata,
        },
      });
    }
    const mentions = await tx.measureRevisionReaderGuide.findMany({
      where: { guideId, status: "APPROVED" },
      select: {
        revision: { select: { measure: { select: { id: true, electionId: true } } } },
      },
    });
    const measures = [
      ...new Map(
        mentions.map(({ revision }) => [revision.measure.id, revision.measure] as const)
      ).values(),
    ];
    await syncSearchDocuments(
      tx,
      measures.map(({ id }) => id)
    );
    return measures;
  });
  for (const measure of measures) invalidateMeasureTags(measure.id, measure.electionId);
  return measures.length;
}

export async function listReaderGuideDetectionCandidates(input: {
  electionSlug: string;
  limit: number;
  after?: string;
}) {
  return db.measure.findMany({
    where: {
      AND: [
        PUBLIC_PRESIDENTIAL_MEASURE_WHERE,
        {
          publishedRevision: {
            is: {
              readerGuideDetectionRuns: {
                none: { detectorVersion: READER_GUIDE_DETECTOR_VERSION },
              },
            },
          },
        },
      ],
      election: { slug: input.electionSlug },
      ...(input.after ? { id: { gt: input.after } } : {}),
    },
    orderBy: { id: "asc" },
    take: input.limit,
    select: {
      id: true,
      theme: true,
      publishedRevisionId: true,
      candidacy: { select: { candidateName: true } },
    },
  });
}
