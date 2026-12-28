import { db, type DbTransactionClient } from "@/lib/db";
import { invalidateEntity, revalidateTags } from "@/lib/cache";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";
import type { RequestMeta } from "@/lib/security/audit";
import {
  electionAnnuleeDedupeKey,
  parseIsoDay,
  planMaireReplacement,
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
  revalidateTags([`territoire:${outcome.communeId}`], "minutes");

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
    select: { id: true },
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
      select: { id: true },
    });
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
    const row = existing
      ? await tx.territoireEvenement.update({
          where: { id: existing.id },
          data,
          select: { id: true },
        })
      : await tx.territoireEvenement.create({ data: { ...data, dedupeKey }, select: { id: true } });

    await tx.auditLog.create({
      data: {
        action: existing ? "UPDATE" : "CREATE",
        entityType: "TerritoireEvenement",
        entityId: row.id,
        changes: { ...data, occurredOn: input.decisionDate },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    return { id: row.id, created: !existing };
  });

  revalidateTags([`territoire:${commune.id}`], "minutes");
  return { kind: "saved", ...saved };
}

/** Withdraws an annulment entered by mistake: the event leaves every public surface. */
export async function retirerElectionAnnulee(
  id: string,
  meta: RequestMeta
): Promise<{ kind: "withdrawn" } | { kind: "not-found" }> {
  const row = await db.territoireEvenement.findFirst({
    where: { id, type: "ELECTION_ANNULEE", status: "PUBLISHED" },
    select: { id: true, territoryCode: true },
  });
  if (!row) return { kind: "not-found" };

  await db.$transaction([
    db.territoireEvenement.update({ where: { id }, data: { status: "REJECTED" } }),
    db.auditLog.create({
      data: {
        action: "UPDATE",
        entityType: "TerritoireEvenement",
        entityId: id,
        changes: { status: "REJECTED", motif: "annulation retirée par un administrateur" },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    }),
  ]);
  if (row.territoryCode) revalidateTags([`territoire:${row.territoryCode}`], "minutes");
  return { kind: "withdrawn" };
}
