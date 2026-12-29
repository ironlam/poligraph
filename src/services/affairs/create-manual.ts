import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { db, type DbTransactionClient } from "@/lib/db";
import { generateAffairSlug } from "@/lib/utils";
import { computeSeverity, isInherentlyMandateCategory } from "@/config/labels";
import { resolveAffairPolitician } from "@/lib/affair-matching";
import type { RequestMeta } from "@/lib/security/audit";
import type { createAffairSchema } from "@/lib/validations/affairs";

/**
 * An affair typed by an admin, in the admin form or in a JSON import. Both doors share this
 * module, so the two cannot drift on the resolver, the severity or the draft status.
 */
export type ManualAffairInput = z.infer<typeof createAffairSchema>;

export type ManualAffairResolution = {
  decisionId: string;
  /** The resolver named someone else with confidence: the admin's choice is recorded as such. */
  manualOverride: boolean;
  warning: string | null;
};

/**
 * Runs the affair-to-politician resolver and persists its decision, before the transaction that
 * creates the affair (the resolver writes through its own client). The decision stays unreviewed:
 * once linked to the draft, `assertPublishable` requires a human review, whatever the judgment.
 *
 * The politician may not exist yet (JSON import of a new profile): the resolver then cannot name
 * them, and the decision says so.
 */
export async function resolveManualAffair(
  input: Pick<ManualAffairInput, "title" | "description" | "factsDate">,
  politicianId: string | null
): Promise<ManualAffairResolution> {
  const resolution = await resolveAffairPolitician({
    text: [input.title, input.description].join("\n\n"),
    metadata: {
      source: "MANUAL",
      // Two identical creations must not reuse, then move, the same decision.
      sourceRef: `admin:manual:${randomUUID()}`,
      factsDate: input.factsDate ? new Date(input.factsDate) : null,
    },
  });
  const manualOverride =
    resolution.judgment === "SAME" &&
    resolution.topCandidateId !== null &&
    resolution.topCandidateId !== politicianId;
  const warning = manualOverride
    ? `Le résolveur a détecté une personnalité différente (${resolution.topCandidateId}) de celle choisie (${politicianId ?? "nouvelle fiche"}). Veuillez vérifier.`
    : null;
  return { decisionId: resolution.decisionId, manualOverride, warning };
}

async function freeAffairSlug(client: DbTransactionClient, base: string): Promise<string> {
  let slug = base;
  let counter = 1;
  while (await client.affair.findUnique({ where: { slug }, select: { id: true } })) {
    slug = `${base}-${counter}`;
    counter++;
  }
  return slug;
}

/**
 * Creates the affair, always as a DRAFT with its sources, links the resolver decision and writes
 * the audit row, inside the caller's transaction. Publication is a separate human gesture through
 * the publication guard.
 */
export async function createManualDraftAffairInTx(
  tx: DbTransactionClient,
  data: ManualAffairInput,
  politician: { id: string; slug: string },
  resolution: ManualAffairResolution,
  meta: RequestMeta
) {
  const slug = await freeAffairSlug(tx, generateAffairSlug(politician.slug, data.title));
  const mandateRelated = data.isRelatedToMandate ?? isInherentlyMandateCategory(data.category);
  const severity = computeSeverity(data.category, mandateRelated);

  const created = await tx.affair.create({
    data: {
      politicianId: politician.id,
      title: data.title,
      slug,
      description: data.description,
      status: data.status,
      category: data.category,
      // Explicit property, not a conditional spread: the CI-01 guard scans this payload to prove
      // that no publication slips in, and a spread makes that unprovable.
      jurisdictionOrder: data.jurisdictionOrder ?? "PENAL",
      severity,
      isRelatedToMandate: mandateRelated,
      publicationStatus: "DRAFT",
      involvement: data.involvement || "MENTIONED_ONLY",
      subjectLabel: data.subjectLabel?.trim() || null,
      subjectKind: data.subjectKind || null,
      subjectNote: data.subjectNote?.trim() || null,
      involvementNote: data.involvementNote?.trim() || null,
      factsDate: data.factsDate ? new Date(data.factsDate) : null,
      startDate: data.startDate ? new Date(data.startDate) : null,
      verdictDate: data.verdictDate ? new Date(data.verdictDate) : null,
      sentence: data.sentence || null,
      appeal: data.appeal || false,
      prisonMonths: data.prisonMonths || null,
      // `?? null` and not `|| null`: 0 means "entirely suspended", not "absent" (#576).
      prisonFirmMonths: data.prisonFirmMonths ?? null,
      fineAmount: data.fineAmount || null,
      ineligibilityMonths: data.ineligibilityMonths || null,
      ineligibilityFirmMonths: data.ineligibilityFirmMonths ?? null,
      communityService: data.communityService || null,
      otherSentence: data.otherSentence || null,
      court: data.court || null,
      caseNumber: data.caseNumber || null,
      sources: {
        create: data.sources.map((s) => ({
          url: s.url,
          title: s.title,
          publisher: s.publisher,
          publishedAt: new Date(s.publishedAt),
          excerpt: s.excerpt || null,
          sourceType: s.sourceType || "MANUAL",
        })),
      },
    },
    include: {
      sources: true,
      politician: { select: { fullName: true } },
    },
  });

  await tx.affairPoliticianDecision.update({
    where: { id: resolution.decisionId },
    data: {
      affairId: created.id,
      ...(resolution.manualOverride
        ? { judgment: "MANUAL_OVERRIDE", chosenPoliticianId: politician.id }
        : {}),
    },
  });
  await tx.auditLog.create({
    data: {
      action: "CREATE",
      entityType: "Affair",
      entityId: created.id,
      changes: {
        title: created.title,
        politician: created.politician.fullName,
        resolverDecisionId: resolution.decisionId,
      },
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    },
  });
  return created;
}

/** The admin form's path: one affair, one transaction. */
export function createManualDraftAffair(
  data: ManualAffairInput,
  politician: { id: string; slug: string },
  resolution: ManualAffairResolution,
  meta: RequestMeta
) {
  return db.$transaction((tx) =>
    createManualDraftAffairInTx(tx, data, politician, resolution, meta)
  );
}
