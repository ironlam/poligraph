import { db } from "@/lib/db";
import type { RequestMeta } from "@/lib/security/audit";

/**
 * Rejecting an unpublished social post is the only social move a batch may make. Approving queues
 * the text for Bluesky and X, a publication outside the site: it stays one post at a time.
 *
 * A post waiting longer than STALE_SOCIAL_POST_DAYS speaks of a vote, an affair or a figure that
 * is no longer news. Measured on 2027-01-02: 961 posts waiting, the most recent from 2026-11-17.
 */
export const STALE_SOCIAL_POST_DAYS = 30;

/**
 * Ceiling of the "reject every stale post" batch. Past it the batch is refused whole and the
 * constant is to be revisited: a backlog that large means the generator itself needs a look.
 */
export const STALE_SOCIAL_POST_CAP = 5_000;

export type SocialBulkResult =
  | { ok: true; rejected: number; skipped: number }
  | { ok: false; reason: "TOO_MANY"; count: number }
  | { ok: false; reason: "CHANGED" }
  | { ok: false; reason: "CUTOFF_TOO_RECENT" };

/** Thrown inside the transaction to roll it back, turned into a returned refusal outside. */
class ConcurrentChange extends Error {}

export function staleSocialPostCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - STALE_SOCIAL_POST_DAYS * 24 * 60 * 60 * 1000);
}

export function countStaleSocialPosts(cutoff: Date): Promise<number> {
  return db.socialPost.count({ where: { status: "PENDING_REVIEW", createdAt: { lt: cutoff } } });
}

/**
 * Rejects the posts of `ids` that are still waiting for review. A post approved, posted or
 * rejected in the meantime is left as it is and counted in `skipped`: the status condition sits in
 * the same statement as the write, so a concurrent approval cannot be overwritten.
 */
export async function rejectSocialPostsBulk(
  ids: string[],
  meta: RequestMeta
): Promise<SocialBulkResult> {
  return rejectPending({ id: { in: ids } }, ids.length, meta, { bulk: true });
}

/**
 * Rejects every post created before `cutoff` and still waiting, in one transaction. The screen
 * sends back the cutoff its count was computed with, so the batch acts on the set it announced
 * and not on posts that crossed the threshold since. A cutoff more recent than the rule allows is
 * refused.
 */
export async function rejectStaleSocialPosts(
  cutoff: Date,
  meta: RequestMeta,
  now: Date = new Date()
): Promise<SocialBulkResult> {
  if (cutoff.getTime() > staleSocialPostCutoff(now).getTime()) {
    return { ok: false, reason: "CUTOFF_TOO_RECENT" };
  }
  return rejectPending({ createdAt: { lt: cutoff } }, null, meta, {
    bulk: true,
    reason: `en attente depuis plus de ${STALE_SOCIAL_POST_DAYS} jours`,
  });
}

async function rejectPending(
  scope: { id: { in: string[] } } | { createdAt: { lt: Date } },
  requested: number | null,
  meta: RequestMeta,
  note: Record<string, unknown>
): Promise<SocialBulkResult> {
  try {
    return await db.$transaction(async (tx): Promise<SocialBulkResult> => {
      const pending = await tx.socialPost.findMany({
        where: { ...scope, status: "PENDING_REVIEW" },
        select: { id: true },
        orderBy: { createdAt: "asc" },
        take: STALE_SOCIAL_POST_CAP + 1,
      });
      if (pending.length > STALE_SOCIAL_POST_CAP) {
        return { ok: false, reason: "TOO_MANY", count: pending.length };
      }
      const pendingIds = pending.map((post) => post.id);
      const skipped = requested === null ? 0 : requested - pendingIds.length;
      if (pendingIds.length === 0) return { ok: true, rejected: 0, skipped };

      const { count } = await tx.socialPost.updateMany({
        where: { id: { in: pendingIds }, status: "PENDING_REVIEW" },
        data: { status: "REJECTED" },
      });
      if (count !== pendingIds.length) {
        // A post left review between the read and the write: roll back rather than audit rows
        // that did not move.
        throw new ConcurrentChange();
      }
      await tx.auditLog.createMany({
        data: pendingIds.map((id) => ({
          action: "UPDATE",
          entityType: "SocialPost",
          entityId: id,
          changes: { status: { from: "PENDING_REVIEW", to: "REJECTED" }, ...note },
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
        })),
      });
      return { ok: true, rejected: count, skipped };
    });
  } catch (error) {
    if (error instanceof ConcurrentChange) return { ok: false, reason: "CHANGED" };
    throw error;
  }
}
