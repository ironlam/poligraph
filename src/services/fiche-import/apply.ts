import { db, type DbTransactionClient } from "@/lib/db";
import { invalidateEntity } from "@/lib/cache";
import type { RequestMeta } from "@/lib/security/audit";
import { createDraftPoliticianInTx } from "@/lib/politicians/create-draft";
import { createLocalMandateInTx } from "@/lib/mandates/create-local";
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
import { createDraftEventInTx } from "@/services/affairs/events/service";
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
  const resolutions: ManualAffairResolution[] = [];
  for (const affair of input.affairs) {
    resolutions.push(await resolveManualAffair(affair, resolved.existing?.id ?? null));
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

  // A new profile is a draft with no public page. On an existing one, only the mandates change
  // what the profile shows: the affairs and steps are drafts.
  if (resolved.existing && created.mandates > 0) {
    await requestProfileRefresh({ politicianIds: [resolved.existing.id] }, "admin:import-fiche");
    invalidateEntity("mandate");
    invalidateEntity("politician", resolved.existing.slug);
  }

  return { kind: "imported", report, created };
}

async function writeFiche(
  tx: DbTransactionClient,
  input: FicheImport,
  resolved: FicheImportResolved,
  resolutions: ManualAffairResolution[],
  acknowledgedHomonymIds: string[],
  meta: RequestMeta
): Promise<FicheImportCreated> {
  const person = await writePolitician(tx, input, resolved, acknowledgedHomonymIds, meta);

  for (const [index, mandate] of input.mandates.entries()) {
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
  }

  const affairs: FicheImportCreated["affairs"] = [];
  const warnings: string[] = [];
  for (const [index, { events, ...affair }] of input.affairs.entries()) {
    const resolution = resolutions[index]!;
    if (resolution.warning) warnings.push(`affaire ${index + 1} : ${resolution.warning}`);
    const row = await createManualDraftAffairInTx(
      tx,
      { ...affair, politicianId: person.id },
      person,
      resolution,
      meta
    );
    for (const [e, event] of events.entries()) {
      const result = await createDraftEventInTx(tx, row.id, event, meta);
      if (!result.ok) {
        const detail = result.messages?.join(" ") ?? result.reason;
        throw new ImportAbort(`affaire ${index + 1} › étape ${e + 1} : ${detail}`);
      }
    }
    affairs.push({ id: row.id, title: row.title, events: events.length });
  }

  await tx.auditLog.create({
    data: {
      action: "IMPORT",
      entityType: "Politician",
      entityId: person.id,
      changes: {
        format: FICHE_IMPORT_FORMAT,
        politicianCreated: person.created,
        mandates: input.mandates.length,
        affairIds: affairs.map((a) => a.id),
        events: affairs.reduce((sum, a) => sum + a.events, 0),
      },
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    },
  });

  return {
    politician: { id: person.id, fullName: person.fullName, created: person.created },
    mandates: input.mandates.length,
    affairs,
    warnings,
  };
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
