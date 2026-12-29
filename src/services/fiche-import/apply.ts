import { db, type DbTransactionClient } from "@/lib/db";
import { invalidateEntity } from "@/lib/cache";
import type { RequestMeta } from "@/lib/security/audit";
import { createDraftPoliticianInTx } from "@/lib/politicians/create-draft";
import { createLocalMandateInTx } from "@/lib/mandates/create-local";
import { correctMandateInTx } from "@/lib/mandates/correct";
import { computeSeverity, isInherentlyMandateCategory } from "@/config/labels";
import type { AffairDiffField } from "@/lib/fiche-import/diff";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";
import {
  FICHE_IMPORT_FORMAT,
  isExistingPolitician,
  type FicheImport,
} from "@/lib/fiche-import/schema";
import {
  createManualDraftAffairInTx,
  resolveManualAffair,
  type ManualAffairResolution,
} from "@/services/affairs/create-manual";
import { createDraftEventInTx, updateDraftEventInTx } from "@/services/affairs/events/service";
import type { FicheImportCreated, FicheImportReport } from "@/types/fiche-import";
import { analyzeFicheImport, type FicheImportResolved } from "./analyze";

export type ApplyFicheImportResult =
  | { kind: "imported"; report: FicheImportReport; created: FicheImportCreated }
  /** Nothing was written: the report says why. */
  | { kind: "refused"; report: FicheImportReport };

/** Thrown inside the transaction to roll everything back with a message for the editor. */
class ImportAbort extends Error {}

/** One import is a few dozen rows; the default 5 s leaves no margin on a cold pool. */
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 } as const;

/**
 * Writes a whole fiche, or nothing: the profile (new, as a DRAFT, or existing), its local
 * mandates, a party affiliation for a new profile, and each affair as a DRAFT with its sources and
 * its steps, also DRAFT. Every row goes through the creator the admin forms use, so the same
 * rules, locks and audit rows apply. Nothing is published: each affair and each step is published
 * later, one by one, through the publication guard.
 *
 * `acknowledgedHomonymIds` plays the same role as in the creation form: a namesake that appeared
 * between the check and the write refuses the import.
 */
export async function applyFicheImport(
  input: FicheImport,
  notices: string[],
  acknowledgedHomonymIds: string[],
  meta: RequestMeta
): Promise<ApplyFicheImportResult> {
  const { report, resolved } = await analyzeFicheImport(input, notices);
  if (report.errors.length > 0) return { kind: "refused", report };

  // The resolver writes its decision through its own client, so it runs before the transaction,
  // as in the admin form. A rolled-back import leaves these decisions unlinked, never wrong.
  // Only for the affairs this import creates.
  const resolutions: Array<ManualAffairResolution | null> = [];
  for (const [index, affair] of input.affairs.entries()) {
    resolutions.push(
      resolved.affairs[index]?.existing
        ? null
        : await resolveManualAffair(affair, resolved.existing?.id ?? null)
    );
  }

  let created: FicheImportCreated;
  try {
    created = await db.$transaction(
      (tx) => writeFiche(tx, input, resolved, resolutions, acknowledgedHomonymIds, meta),
      TRANSACTION_OPTIONS
    );
  } catch (error) {
    if (!(error instanceof ImportAbort)) throw error;
    return { kind: "refused", report: { ...report, errors: [error.message] } };
  }

  // Downstream work only for what really changed (an identical re-import never gets here: the
  // analysis refuses it). A new profile is a draft with no public page; drafts change nothing
  // public. On an existing profile, mandates and sources added to a published affair do.
  if (resolved.existing) {
    const { id, slug } = resolved.existing;
    const mandatesChanged = resolved.mandates.some((m) => m.action !== "unchanged");
    const correctedMandate = resolved.mandates.some((m) => m.action === "update");
    const publicSources = resolved.affairs.some(
      (a) => a.existing?.published && a.newSources.length > 0
    );
    if (mandatesChanged || publicSources) {
      await requestProfileRefresh({ politicianIds: [id] }, "admin:import-fiche");
      invalidateEntity("politician", slug);
    }
    if (mandatesChanged) invalidateEntity("mandate");
    if (correctedMandate) {
      // As the correction route: mayor listings, municipal pages, party seats and groups read
      // mandates under their own tags.
      invalidateEntity("election");
      invalidateEntity("election-2026");
      invalidateEntity("party");
      invalidateEntity("vote");
    }
    if (publicSources) invalidateEntity("affair");
  }

  return { kind: "imported", report, created };
}

async function writeFiche(
  tx: DbTransactionClient,
  input: FicheImport,
  resolved: FicheImportResolved,
  resolutions: Array<ManualAffairResolution | null>,
  acknowledgedHomonymIds: string[],
  meta: RequestMeta
): Promise<FicheImportCreated> {
  const person = await writePolitician(tx, input, resolved, acknowledgedHomonymIds, meta);
  const applied = { created: 0, updated: 0 };

  for (const [index, mandate] of input.mandates.entries()) {
    const plan = resolved.mandates[index]!;
    if (plan.action === "unchanged") continue;
    if (plan.action === "update") {
      const result = await correctMandateInTx(
        tx,
        plan.mandateId,
        {
          action: "CORRECT",
          politicianId: person.id,
          expectedUpdatedAt: plan.expectedUpdatedAt,
          reason: mandate.correctionReason!,
          sourceUrl: mandate.sourceUrl,
          title: mandate.title,
          institution: mandate.institution,
          startDate: mandate.startDate,
          endDate: mandate.endDate ?? null,
          isCurrent: mandate.isCurrent,
          officialUrl: mandate.officialUrl ?? null,
        },
        meta
      );
      if (result.kind !== "saved") {
        const messages = {
          "not-found": "a disparu de la fiche",
          conflict: "a changé depuis la vérification, vérifiez à nouveau",
          "dedicated-editor": "se corrige dans son outil dédié",
          "already-current": "un autre mandat de ce type est déjà en cours",
        };
        throw new ImportAbort(
          `mandat ${index + 1} : ${messages[result.kind]}. Rien n'a été écrit.`
        );
      }
      applied.updated++;
      continue;
    }
    const result = await createLocalMandateInTx(tx, person.id, mandate, meta);
    if (result.kind === "commune-not-found") {
      throw new ImportAbort(`mandat ${index + 1} : aucune commune ${result.communeId}.`);
    }
    if (result.kind === "duplicate") {
      throw new ImportAbort(`mandat ${index + 1} : déjà enregistré à cette date de début.`);
    }
    if (result.kind === "politician-not-found") {
      throw new ImportAbort("La fiche a disparu pendant l'import. Rien n'a été écrit.");
    }
    applied.created++;
  }

  const affairs: FicheImportCreated["affairs"] = [];
  const warnings: string[] = [];
  for (const [index, { events, existing: _ref, ...affair }] of input.affairs.entries()) {
    const plan = resolved.affairs[index]!;
    let affairId: string;
    let title: string;
    let touched = false;

    if (!plan.existing) {
      const resolution = resolutions[index]!;
      if (resolution.warning) warnings.push(`affaire ${index + 1} : ${resolution.warning}`);
      const row = await createManualDraftAffairInTx(
        tx,
        { ...affair, politicianId: person.id },
        person,
        resolution,
        meta
      );
      affairId = row.id;
      title = row.title;
      applied.created += 1 + affair.sources.length;
      touched = true;
    } else {
      affairId = plan.existing.id;
      title = affair.title;
      if (plan.fields.length > 0) {
        await updateDraftAffairFields(tx, affairId, affair, plan.fields, meta);
        applied.updated++;
        touched = true;
      }
      if (plan.newSources.length > 0) {
        const added = await tx.source.createMany({
          data: plan.newSources.map((s) => {
            const source = affair.sources[s]!;
            return {
              affairId,
              url: source.url,
              title: source.title,
              publisher: source.publisher,
              publishedAt: new Date(source.publishedAt),
              excerpt: source.excerpt || null,
              sourceType: source.sourceType || "MANUAL",
            };
          }),
          skipDuplicates: true,
        });
        applied.created += added.count;
        touched = true;
      }
    }

    for (const [e, event] of events.entries()) {
      const eventPlan = plan.events[e] ?? { action: "create" as const };
      if (eventPlan.action === "unchanged" || eventPlan.action === "manual") continue;
      const result =
        eventPlan.action === "update"
          ? await updateDraftEventInTx(tx, affairId, eventPlan.eventId, event, meta)
          : await createDraftEventInTx(tx, affairId, event, meta);
      if (!result.ok) {
        const detail = result.messages?.join(" ") ?? result.reason;
        throw new ImportAbort(`affaire ${index + 1} › étape ${e + 1} : ${detail}`);
      }
      if (eventPlan.action === "update") applied.updated++;
      else applied.created++;
      touched = true;
    }
    if (touched) affairs.push({ id: affairId, title, created: !plan.existing });
  }

  await tx.auditLog.create({
    data: {
      action: "IMPORT",
      entityType: "Politician",
      entityId: person.id,
      changes: {
        format: FICHE_IMPORT_FORMAT,
        politicianCreated: person.created,
        created: applied.created,
        updated: applied.updated,
        affairIds: affairs.map((a) => a.id),
      },
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    },
  });

  return {
    politician: { id: person.id, fullName: person.fullName, created: person.created },
    applied,
    affairs,
    warnings,
  };
}

/**
 * Writes the changed fields of a DRAFT affair, nothing else: an unchanged field gets `undefined`,
 * which Prisma leaves alone. The slug stays, as in the edit form without "regenerate". Guarded on
 * DRAFT in the same statement, so an affair published since the check is never touched.
 */
async function updateDraftAffairFields(
  tx: DbTransactionClient,
  affairId: string,
  affair: Omit<FicheImport["affairs"][number], "events" | "existing">,
  fields: AffairDiffField[],
  meta: RequestMeta
) {
  const changed = new Set<string>(fields);
  const pick = <T>(field: AffairDiffField, value: T): T | undefined =>
    changed.has(field) ? value : undefined;
  const day = (value: string | null | undefined) => (value ? new Date(value) : null);
  const severityChanged = changed.has("category") || changed.has("isRelatedToMandate");
  const mandateRelated = affair.isRelatedToMandate ?? isInherentlyMandateCategory(affair.category);

  const result = await tx.affair.updateMany({
    where: { id: affairId, publicationStatus: "DRAFT" },
    data: {
      title: pick("title", affair.title),
      description: pick("description", affair.description),
      status: pick("status", affair.status),
      category: pick("category", affair.category),
      jurisdictionOrder: pick("jurisdictionOrder", affair.jurisdictionOrder),
      severity: severityChanged ? computeSeverity(affair.category, mandateRelated) : undefined,
      isRelatedToMandate: severityChanged ? mandateRelated : undefined,
      involvement: pick("involvement", affair.involvement),
      involvementNote: pick("involvementNote", affair.involvementNote?.trim() || null),
      subjectLabel: pick("subjectLabel", affair.subjectLabel?.trim() || null),
      subjectKind: pick("subjectKind", affair.subjectKind || null),
      subjectNote: pick("subjectNote", affair.subjectNote?.trim() || null),
      factsDate: pick("factsDate", day(affair.factsDate)),
      startDate: pick("startDate", day(affair.startDate)),
      verdictDate: pick("verdictDate", day(affair.verdictDate)),
      court: pick("court", affair.court || null),
      caseNumber: pick("caseNumber", affair.caseNumber || null),
      sentence: pick("sentence", affair.sentence || null),
      appeal: pick("appeal", affair.appeal ?? false),
      prisonMonths: pick("prisonMonths", affair.prisonMonths ?? null),
      prisonFirmMonths: pick("prisonFirmMonths", affair.prisonFirmMonths ?? null),
      fineAmount: pick("fineAmount", affair.fineAmount ?? null),
      ineligibilityMonths: pick("ineligibilityMonths", affair.ineligibilityMonths ?? null),
      ineligibilityFirmMonths: pick(
        "ineligibilityFirmMonths",
        affair.ineligibilityFirmMonths ?? null
      ),
      communityService: pick("communityService", affair.communityService ?? null),
      otherSentence: pick("otherSentence", affair.otherSentence || null),
    },
  });
  if (result.count === 0) {
    throw new ImportAbort(
      "Une affaire a été publiée pendant l'import : vérifiez à nouveau. Rien n'a été écrit."
    );
  }
  await tx.auditLog.create({
    data: {
      action: "UPDATE",
      entityType: "Affair",
      entityId: affairId,
      changes: { source: "import-fiche", fields },
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    },
  });
}

async function writePolitician(
  tx: DbTransactionClient,
  input: FicheImport,
  resolved: FicheImportResolved,
  acknowledgedHomonymIds: string[],
  meta: RequestMeta
): Promise<{ id: string; slug: string; fullName: string; created: boolean }> {
  const politician = input.politician;
  if (isExistingPolitician(politician)) {
    if (!resolved.existing) throw new ImportAbort("Fiche existante introuvable.");
    const locked = await tx.$queryRaw<Array<{ id: string; slug: string; fullName: string }>>`
      SELECT id, slug, "fullName" FROM "Politician" WHERE id = ${resolved.existing.id} FOR UPDATE
    `;
    const row = locked[0];
    if (!row) throw new ImportAbort("La fiche a disparu pendant l'import. Rien n'a été écrit.");
    return { ...row, created: false };
  }

  const { party, ...identity } = politician;
  const result = await createDraftPoliticianInTx(tx, { ...identity, acknowledgedHomonymIds }, meta);
  if (result.kind === "unseen-homonyms") {
    throw new ImportAbort(
      "Une fiche du même nom est apparue depuis la vérification. Vérifiez à nouveau avant d'importer."
    );
  }
  if (result.kind === "slug-taken") {
    throw new ImportAbort(
      `L'identifiant d'URL « ${result.slug} » est déjà pris par une autre fiche.`
    );
  }
  const fullName = `${identity.firstName.trim()} ${identity.lastName.trim()}`;

  if (party && resolved.party) {
    const membership = await tx.partyMembership.create({
      data: {
        politicianId: result.politician.id,
        partyId: resolved.party.id,
        startDate: party.startDate ? new Date(party.startDate) : null,
        endDate: party.endDate ? new Date(party.endDate) : null,
      },
      select: { id: true },
    });
    // A new profile has no other affiliation: an open one is its current party.
    if (!party.endDate) {
      await tx.politician.update({
        where: { id: result.politician.id },
        data: { currentPartyId: resolved.party.id },
      });
    }
    await tx.auditLog.create({
      data: {
        action: "CREATE",
        entityType: "PartyMembership",
        entityId: membership.id,
        changes: {
          politicianId: result.politician.id,
          party: resolved.party.shortName,
          startDate: party.startDate ?? null,
          endDate: party.endDate ?? null,
          current: !party.endDate,
        },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });
  }

  return { id: result.politician.id, slug: result.politician.slug, fullName, created: true };
}
