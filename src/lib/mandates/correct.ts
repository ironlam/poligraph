import type { z } from "zod/v4";
import type { Prisma } from "@/generated/prisma";
import { db, type DbTransactionClient } from "@/lib/db";
import type { RequestMeta } from "@/lib/security";
import type { correctMandateSchema } from "@/lib/security/schemas/mandate";
import { supportsMandateCorrection } from "@/config/mandate-corrections";
import { parsePartialDate } from "./dates";

export type CorrectMandateInput = z.infer<typeof correctMandateSchema>;
type Input = CorrectMandateInput;
export type CorrectMandateResult =
  | { kind: "saved"; politicianId: string; slug: string }
  | { kind: "not-found" | "conflict" | "dedicated-editor" | "already-current" };

const extensions = {
  localData: true,
  governmentData: true,
  parliamentaryData: true,
  europeanData: true,
} as const;
const auditJson = (value: unknown): Prisma.InputJsonObject => JSON.parse(JSON.stringify(value));

/** The write and its complete before/after evidence commit together, or neither does. */
export async function correctMandate(
  id: string,
  input: Input,
  meta: RequestMeta
): Promise<CorrectMandateResult> {
  return db.$transaction((tx) => correctMandateInTx(tx, id, input, meta));
}

/** The same correction inside a transaction the caller owns (the JSON import). */
export async function correctMandateInTx(
  tx: DbTransactionClient,
  id: string,
  input: Input,
  meta: RequestMeta
): Promise<CorrectMandateResult> {
  // Serialize corrections to this profile, including two attempts to activate different terms.
  const holders = await tx.$queryRaw<Array<{ slug: string }>>`
    SELECT slug FROM "Politician" WHERE id = ${input.politicianId} FOR UPDATE
  `;
  if (!holders[0]) return { kind: "not-found" };
  // Syncs do not lock the profile. Lock the mandate too before checking the edit version.
  await tx.$queryRaw`
    SELECT id FROM "Mandate" WHERE id = ${id} AND "politicianId" = ${input.politicianId} FOR UPDATE
  `;
  const existing = await tx.mandate.findUnique({ where: { id }, include: extensions });
  if (!existing || existing.politicianId !== input.politicianId) return { kind: "not-found" };
  if (existing.updatedAt.toISOString() !== input.expectedUpdatedAt) return { kind: "conflict" };
  if (!supportsMandateCorrection(existing.type) || existing.governmentData) {
    return { kind: "dedicated-editor" };
  }

  let after = null;
  if (input.action === "REMOVE") {
    await tx.mandate.delete({ where: { id } });
  } else {
    if (input.isCurrent && (existing.type === "DEPUTE" || existing.type === "SENATEUR")) {
      const current = await tx.mandate.findFirst({
        where: {
          politicianId: existing.politicianId,
          type: existing.type,
          isCurrent: true,
          id: { not: id },
        },
        select: { id: true },
      });
      if (current) return { kind: "already-current" };
    }
    const start = parsePartialDate(input.startDate)!;
    const end = input.endDate ? parsePartialDate(input.endDate)! : null;
    after = await tx.mandate.update({
      where: { id },
      data: {
        title: input.title,
        institution: input.institution,
        startDate: start.date,
        startDatePrecision: start.precision,
        endDate: end?.date ?? null,
        endDatePrecision: end?.precision ?? "DAY",
        isCurrent: input.isCurrent,
        sourceUrl: input.sourceUrl,
        officialUrl: input.officialUrl,
      },
      include: extensions,
    });
  }
  await tx.auditLog.create({
    data: {
      action: input.action === "REMOVE" ? "DELETE" : "UPDATE",
      entityType: "Mandate",
      entityId: id,
      changes: auditJson({
        before: existing,
        after,
        reason: input.reason,
        evidenceUrl: input.sourceUrl,
      }),
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    },
  });
  return { kind: "saved", politicianId: existing.politicianId, slug: holders[0].slug };
}
