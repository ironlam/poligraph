import { Prisma } from "@/generated/prisma";
import { db } from "@/lib/db";
import { revalidateTags } from "@/lib/cache";
import { isChangelogPublishable } from "@/lib/changelog/publish-guard";
import type { RequestMeta } from "@/lib/security/audit";

export type ChangelogBulkStatus = "DRAFT" | "PUBLISHED";

export type ChangelogBulkResult =
  | { ok: true; changed: number; unchanged: number }
  | { ok: false; reason: "MISSING"; count: number }
  | { ok: false; reason: "NO_SOURCE"; titles: string[] };

interface LockedEntry {
  id: string;
  status: string;
  sourceUrl: string | null;
  title: string;
}

/**
 * Publishes or unpublishes several changelog entries in one transaction, all or nothing.
 *
 * The rows are locked first, so the publication guard reads the state the update will change (the
 * same rule as the single-entry PUT). One entry without a source refuses the whole batch and
 * names it: a partial publication would leave the admin guessing which rows moved.
 *
 * Only rows whose status actually changes are written and audited, and the public pages are purged
 * once, only if something changed: a second click on the same selection costs nothing downstream.
 */
export async function setChangelogStatusBulk(
  ids: string[],
  status: ChangelogBulkStatus,
  meta: RequestMeta
): Promise<ChangelogBulkResult> {
  const result = await db.$transaction(async (tx): Promise<ChangelogBulkResult> => {
    const rows = await tx.$queryRaw<LockedEntry[]>`
      SELECT id, status::text AS status, "sourceUrl", title
      FROM "ChangelogEntry"
      WHERE id IN (${Prisma.join(ids)})
      ORDER BY id
      FOR UPDATE
    `;
    if (rows.length !== ids.length) {
      return { ok: false, reason: "MISSING", count: ids.length - rows.length };
    }

    const toChange = rows.filter((row) => row.status !== status);
    if (status === "PUBLISHED") {
      const withoutSource = toChange.filter((row) => !isChangelogPublishable(row));
      if (withoutSource.length > 0) {
        return { ok: false, reason: "NO_SOURCE", titles: withoutSource.map((row) => row.title) };
      }
    }
    if (toChange.length === 0) return { ok: true, changed: 0, unchanged: rows.length };

    await tx.changelogEntry.updateMany({
      where: { id: { in: toChange.map((row) => row.id) } },
      data: { status },
    });
    await tx.auditLog.createMany({
      data: toChange.map((row) => ({
        action: "UPDATE",
        entityType: "ChangelogEntry",
        entityId: row.id,
        changes: { status: { from: row.status, to: status }, bulk: true },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      })),
    });
    return { ok: true, changed: toChange.length, unchanged: rows.length - toChange.length };
  });

  if (result.ok && result.changed > 0) revalidateTags(["changelog"]);
  return result;
}
