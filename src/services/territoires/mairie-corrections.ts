import { db, type DbTransactionClient } from "@/lib/db";
import { invalidateEntity, purgeCommunePages } from "@/lib/cache";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";
import type { RequestMeta } from "@/lib/security/audit";
import {
  delegationSpecialeDedupeKey,
  EVENEMENTS_MAIRIE,
  electionAnnuleeDedupeKey,
  parseIsoDay,
  planDelegationSpeciale,
  planMaireReplacement,
  type DelegationSpecialeInput,
  type ElectionAnnuleeInput,
  type RemplacerMaireInput,
} from "@/lib/territoires/mairie-correction";
import type { Prisma } from "@/generated/prisma";

/**
 * Writes of the town hall corrections (#1662). Each one is sourced, audited, and purges only the
 * commune, the profiles and the listings it changed.
 */

export type RemplacerMaireResult =
  | { kind: "replaced"; mandateId: string; closed: number }
  | { kind: "commune-not-found" }
  | { kind: "politician-not-found" }
  | { kind: "duplicate" }
  | { kind: "before-current" };

/**
 * Records the mayor in office from a sourced act, closing the mandate(s) in place on the same day.
 *
 * The new mandate is `source: MANUAL`: the register sync leaves it alone as long as the register
 * it reads was published before this entry (`isCorrectedAfterRegister`), and judges it as usual
 * afterwards.
 */
export async function remplacerMaire(
  input: RemplacerMaireInput,
  meta: RequestMeta
): Promise<RemplacerMaireResult> {
  const start = parseIsoDay(input.startDate);
  if (!start) throw new Error("startDate should have been validated by the schema");

  const outcome = await db.$transaction(async (tx) => {
    const commune = await tx.commune.findUnique({
      where: { id: input.communeId },
      select: { id: true, name: true, departmentCode: true },
    });
    if (!commune) return { kind: "commune-not-found" as const };

    const found = await tx.politician.findUnique({
      where: { slug: input.politicianSlug },
      select: { id: true },
    });
    if (!found) return { kind: "politician-not-found" as const };
    // Corrections of the same commune wait for each other, whoever they name, so two of them
    // cannot both read the same incumbent and each leave a current mayor.
    await tx.$queryRaw`SELECT id FROM "Commune" WHERE id = ${commune.id} FOR UPDATE`;

    const current = await tx.mandate.findMany({
      where: {
        type: "MAIRE",
        isCurrent: true,
        localData: { communeId: commune.id, sectorLabel: null },
      },
      select: {
        id: true,
        politicianId: true,
        startDate: true,
        politician: { select: { slug: true } },
      },
      // Two are enough to need closing; the bound keeps an anomaly from loading more.
      take: 5,
    });

    const plan = planMaireReplacement(
      current.map((m) => ({
        mandateId: m.id,
        politicianId: m.politicianId,
        startDate: m.startDate,
      })),
      found.id,
      start
    );
    if (plan.kind !== "replace") return { kind: plan.kind };

    for (const mandateId of plan.close) {
      await tx.mandate.update({
        where: { id: mandateId },
        data: { isCurrent: false, endDate: start },
      });
    }

    let mandateId = plan.keep;
    let action: "CREATE" | "UPDATE" = "UPDATE";
    if (!mandateId) {
      mandateId = await createManualMaire(tx, commune, found.id, start, input);
      action = "CREATE";
    }
    await tx.auditLog.create({
      data: {
        action,
        entityType: "Mandate",
        entityId: mandateId,
        changes: {
          correction: "remplacement-maire",
          communeId: commune.id,
          politicianId: found.id,
          startDate: input.startDate,
          closedMandateIds: plan.close,
          keptMandateId: plan.keep,
          sourceUrl: input.sourceUrl,
          reason: input.reason,
        },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });

    return {
      kind: "replaced" as const,
      mandateId,
      closed: plan.close.length,
      communeId: commune.id,
      communeName: commune.name,
      politicianIds: [found.id, ...current.map((m) => m.politicianId)],
      slugs: [input.politicianSlug, ...current.map((m) => m.politician.slug)],
    };
  });

  if (outcome.kind !== "replaced") return outcome;

  // After commit: the profile documents of the new and former mayors, then the caches.
  await requestProfileRefresh(
    { politicianIds: [...new Set(outcome.politicianIds)] },
    "admin:maire-remplacé"
  );
  invalidateEntity("mandate");
  for (const slug of new Set(outcome.slugs)) invalidateEntity("politician", slug);
  purgeCommunePages(outcome.communeId, outcome.communeName);

  return { kind: "replaced", mandateId: outcome.mandateId, closed: outcome.closed };
}

type Tx = DbTransactionClient;

async function createManualMaire(
  tx: Tx,
  commune: { id: string; name: string; departmentCode: string | null },
  politicianId: string,
  start: Date,
  input: RemplacerMaireInput
): Promise<string> {
  const mandate = await tx.mandate.create({
    data: {
      politicianId,
      type: "MAIRE",
      title: `Maire de ${commune.name}`,
      institution: "Commune",
      constituency: `${commune.name} (${commune.id})`,
      departmentCode: commune.departmentCode,
      startDate: start,
      isCurrent: true,
      source: "MANUAL",
      sourceUrl: input.sourceUrl,
      localData: { create: { communeId: commune.id, functionStart: start } },
    },
    select: { id: true },
  });
  return mandate.id;
}

export type ElectionAnnuleeResult =
  | { kind: "saved"; id: string; created: boolean }
  /** Same decision entered again with the same fields: no write, no purge. */
  | { kind: "unchanged" }
  | { kind: "commune-not-found" };

/**
 * Records, or corrects, the annulment of a municipal election as a published event of the
 * commune. Published at once: a person entered it from the judgment, with its source, as for any
 * admin correction. The same decision entered again updates the event.
 */
export async function enregistrerElectionAnnulee(
  input: ElectionAnnuleeInput,
  meta: RequestMeta
): Promise<ElectionAnnuleeResult> {
  const occurredOn = parseIsoDay(input.decisionDate);
  if (!occurredOn) throw new Error("decisionDate should have been validated by the schema");

  const commune = await db.commune.findUnique({
    where: { id: input.communeId },
    select: { id: true, name: true },
  });
  if (!commune) return { kind: "commune-not-found" };

  const dedupeKey = electionAnnuleeDedupeKey(input);
  const payload = {
    electionLabel: input.electionLabel,
    juridiction: input.juridiction,
    definitive: input.definitive,
    partielle: input.partielle,
  } satisfies Prisma.InputJsonObject;

  const saved = await db.$transaction(async (tx) => {
    const existing = await tx.territoireEvenement.findUnique({
      where: { dedupeKey },
      select: { id: true, payload: true, sourceLabel: true, sourceUrl: true, status: true },
    });
    if (
      existing &&
      existing.status === "PUBLISHED" &&
      existing.sourceLabel === input.sourceLabel &&
      existing.sourceUrl === input.sourceUrl &&
      samePayload(existing.payload, payload)
    ) {
      return null;
    }
    const data = {
      type: "ELECTION_ANNULEE",
      territoryType: "COM" as const,
      territoryCode: commune.id,
      occurredOn,
      payload,
      sourceLabel: input.sourceLabel,
      sourceUrl: input.sourceUrl,
      status: "PUBLISHED" as const,
    };
    let row: { id: string };
    let action: "CREATE" | "UPDATE" = "CREATE";
    if (existing) {
      action = "UPDATE";
      row = await tx.territoireEvenement.update({
        where: { id: existing.id },
        data,
        select: { id: true },
      });
    } else {
      row = await tx.territoireEvenement.create({
        data: { ...data, dedupeKey },
        select: { id: true },
      });
    }

    await tx.auditLog.create({
      data: {
        action,
        entityType: "TerritoireEvenement",
        entityId: row.id,
        changes: { ...data, occurredOn: input.decisionDate },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    return { id: row.id, created: !existing };
  });

  if (!saved) return { kind: "unchanged" };
  purgeCommunePages(commune.id, commune.name);
  return { kind: "saved", ...saved };
}

export type DelegationSpecialeResult =
  | { kind: "saved"; id: string; created: boolean; closed: number }
  /** Same order entered again, nothing to close: no write, no purge. */
  | { kind: "unchanged" }
  | { kind: "commune-not-found" }
  | { kind: "before-current" };

/** Whether a stored event payload holds exactly the fields entered, with the same values. */
function samePayload(
  stored: Prisma.JsonValue,
  entered: Record<string, string | boolean | null>
): boolean {
  if (typeof stored !== "object" || stored === null || Array.isArray(stored)) return false;
  const keys = Object.keys(entered);
  if (Object.keys(stored).length !== keys.length) return false;
  return keys.every((key) => (stored[key] ?? null) === entered[key]);
}

/**
 * Records the special delegation that administers the commune, from the prefect's order, and
 * ends the term of the mayor(s) in place on the day it took office: the page then names no mayor
 * and says who administers the commune. The register sync leaves the commune alone as long as its
 * row names a mayor from before the delegation (`isBeforeDelegation`). Entering the mayor of the
 * partial election afterwards ends the delegation on the pages.
 */
export async function enregistrerDelegationSpeciale(
  input: DelegationSpecialeInput,
  meta: RequestMeta
): Promise<DelegationSpecialeResult> {
  const start = parseIsoDay(input.startDate);
  if (!start) throw new Error("startDate should have been validated by the schema");

  const dedupeKey = delegationSpecialeDedupeKey(input);
  const payload = {
    president: input.president,
    partielle: input.partielle,
  } satisfies Prisma.InputJsonObject;

  const outcome = await db.$transaction(async (tx) => {
    const commune = await tx.commune.findUnique({
      where: { id: input.communeId },
      select: { id: true, name: true },
    });
    if (!commune) return { kind: "commune-not-found" as const };
    // Serialised with the mayor corrections of the same commune.
    await tx.$queryRaw`SELECT id FROM "Commune" WHERE id = ${commune.id} FOR UPDATE`;

    const current = await tx.mandate.findMany({
      where: {
        type: "MAIRE",
        isCurrent: true,
        localData: { communeId: commune.id, sectorLabel: null },
      },
      select: {
        id: true,
        politicianId: true,
        startDate: true,
        politician: { select: { slug: true } },
      },
      take: 5,
    });
    const plan = planDelegationSpeciale(
      current.map((m) => ({
        mandateId: m.id,
        politicianId: m.politicianId,
        startDate: m.startDate,
      })),
      start
    );
    if (plan.kind === "before-current") return { kind: "before-current" as const };

    for (const mandateId of plan.close) {
      await tx.mandate.update({
        where: { id: mandateId },
        data: { isCurrent: false, endDate: start },
      });
    }

    const existing = await tx.territoireEvenement.findUnique({
      where: { dedupeKey },
      select: { id: true, payload: true, sourceLabel: true, sourceUrl: true, status: true },
    });
    if (
      existing &&
      plan.close.length === 0 &&
      existing.status === "PUBLISHED" &&
      existing.sourceLabel === input.sourceLabel &&
      existing.sourceUrl === input.sourceUrl &&
      samePayload(existing.payload, payload)
    ) {
      return { kind: "unchanged" as const };
    }
    const data = {
      type: "DELEGATION_SPECIALE",
      territoryType: "COM" as const,
      territoryCode: commune.id,
      occurredOn: start,
      payload,
      sourceLabel: input.sourceLabel,
      sourceUrl: input.sourceUrl,
      status: "PUBLISHED" as const,
    };
    let row: { id: string };
    if (existing) {
      row = await tx.territoireEvenement.update({
        where: { id: existing.id },
        data,
        select: { id: true },
      });
    } else {
      row = await tx.territoireEvenement.create({
        data: { ...data, dedupeKey },
        select: { id: true },
      });
    }

    let action: "CREATE" | "UPDATE" = "CREATE";
    if (existing) action = "UPDATE";
    await tx.auditLog.create({
      data: {
        action,
        entityType: "TerritoireEvenement",
        entityId: row.id,
        changes: { ...data, occurredOn: input.startDate, closedMandateIds: plan.close },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });

    return {
      kind: "saved" as const,
      id: row.id,
      created: !existing,
      closed: plan.close.length,
      communeId: commune.id,
      communeName: commune.name,
      politicianIds: current.map((m) => m.politicianId),
      slugs: current.map((m) => m.politician.slug),
    };
  });

  if (outcome.kind !== "saved") return outcome;

  if (outcome.closed > 0) {
    await requestProfileRefresh(
      { politicianIds: [...new Set(outcome.politicianIds)] },
      "admin:delegation-speciale"
    );
    invalidateEntity("mandate");
    for (const slug of new Set(outcome.slugs)) invalidateEntity("politician", slug);
  }
  purgeCommunePages(outcome.communeId, outcome.communeName);
  return { kind: "saved", id: outcome.id, created: outcome.created, closed: outcome.closed };
}

/**
 * Withdraws an annulment or a special delegation entered by mistake: the event leaves every
 * public surface. A mayor whose term the delegation closed is not restored: enter them again
 * with "Remplacer le maire", from the act that names them.
 */
export async function retirerEvenementMairie(
  id: string,
  meta: RequestMeta
): Promise<
  { kind: "withdrawn"; type: (typeof EVENEMENTS_MAIRIE)[number] } | { kind: "not-found" }
> {
  const row = await db.territoireEvenement.findFirst({
    where: { id, type: { in: [...EVENEMENTS_MAIRIE] }, status: "PUBLISHED" },
    select: { id: true, type: true, territoryCode: true },
  });
  if (!row) return { kind: "not-found" };

  await db.$transaction([
    db.territoireEvenement.update({ where: { id }, data: { status: "REJECTED" } }),
    db.auditLog.create({
      data: {
        action: "UPDATE",
        entityType: "TerritoireEvenement",
        entityId: id,
        changes: { status: "REJECTED", motif: "retiré par un administrateur" },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    }),
  ]);
  if (row.territoryCode) {
    const commune = await db.commune.findUnique({
      where: { id: row.territoryCode },
      select: { id: true, name: true },
    });
    if (commune) purgeCommunePages(commune.id, commune.name);
  }
  let type: (typeof EVENEMENTS_MAIRIE)[number] = "ELECTION_ANNULEE";
  if (row.type === "DELEGATION_SPECIALE") type = "DELEGATION_SPECIALE";
  return { kind: "withdrawn", type };
}
