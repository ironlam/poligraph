import { Prisma } from "@/generated/prisma";
import { db } from "@/lib/db";
import { invalidateEntity } from "@/lib/cache";
import { canPublishFactCheck } from "@/lib/factchecks/pending-verdict";
import { refreshProfilesForModeration } from "@/lib/politicians/profile-snapshot/moderation";
import type { RequestMeta } from "@/lib/security/audit";

/**
 * The two moves a batch may make. Archiving or excluding stays a per-row choice in the status
 * select: those are rarer and say something specific about one fact-check.
 */
export type FactCheckBulkStatus = "PUBLISHED" | "REJECTED";

export type FactCheckBulkResult =
  | { ok: true; changed: number; unchanged: number }
  | { ok: false; reason: "MISSING"; count: number }
  | { ok: false; reason: "NOT_DRAFT"; titles: string[] }
  | { ok: false; reason: "PENDING_VERDICT"; titles: string[] };

interface LockedFactCheck {
  id: string;
  publicationStatus: string;
  verdict: string;
  title: string;
}

/**
 * Publishes or rejects several drafts at once, all or nothing.
 *
 * A batch moves drafts only. Taking a published fact-check off the site, or bringing back one an
 * editor rejected, archived or excluded, stays a per-row choice in the status select: a "select
 * all" on an unfiltered page must not undo earlier editorial decisions.
 *
 * A fact-check read from a feed without the newsroom's verdict refuses the whole batch when the
 * target is PUBLISHED (the same predicate as the single-row action): Poligraph never publishes a
 * fact-check without the verdict its newsroom gave.
 *
 * Only rows whose status changes are written and audited. A draft moved to REJECTED was never
 * public, so only a publication purges the public pages and recomputes the profiles, once for the
 * batch.
 */
export async function setFactCheckStatusBulk(
  ids: string[],
  status: FactCheckBulkStatus,
  meta: RequestMeta
): Promise<FactCheckBulkResult> {
  const result = await db.$transaction(
    async (tx): Promise<FactCheckBulkResult & { changedIds?: string[] }> => {
      const rows = await tx.$queryRaw<LockedFactCheck[]>`
        SELECT id, "publicationStatus"::text AS "publicationStatus", verdict, title
        FROM "FactCheck"
        WHERE id IN (${Prisma.join(ids)})
        ORDER BY id
        FOR UPDATE
      `;
      if (rows.length !== ids.length) {
        return { ok: false, reason: "MISSING", count: ids.length - rows.length };
      }

      const toChange = rows.filter((row) => row.publicationStatus !== status);
      const notDraft = toChange.filter((row) => row.publicationStatus !== "DRAFT");
      if (notDraft.length > 0) {
        return { ok: false, reason: "NOT_DRAFT", titles: notDraft.map((row) => row.title) };
      }
      const blocked = toChange.filter((row) => !canPublishFactCheck(row, status));
      if (blocked.length > 0) {
        return { ok: false, reason: "PENDING_VERDICT", titles: blocked.map((row) => row.title) };
      }
      if (toChange.length === 0) return { ok: true, changed: 0, unchanged: rows.length };

      const changedIds = toChange.map((row) => row.id);
      await tx.factCheck.updateMany({
        where: { id: { in: changedIds } },
        data: { publicationStatus: status },
      });
      await tx.auditLog.createMany({
        data: toChange.map((row) => ({
          action: "UPDATE",
          entityType: "FactCheck",
          entityId: row.id,
          changes: { publicationStatus: { from: row.publicationStatus, to: status }, bulk: true },
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
        })),
      });
      return {
        ok: true,
        changed: toChange.length,
        unchanged: rows.length - toChange.length,
        changedIds,
      };
    }
  );

  if (!result.ok) return result;
  const { changedIds, ...outcome } = result;
  if (status === "PUBLISHED" && changedIds && changedIds.length > 0) {
    invalidateEntity("factcheck");
    await refreshProfilesForModeration({ factCheckIds: changedIds }, "admin:fact-check-statut-lot");
  }
  return outcome;
}
