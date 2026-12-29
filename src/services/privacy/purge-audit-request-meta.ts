import { db } from "@/lib/db";

/** How long the admin audit trail keeps the address and browser of the request. */
export const AUDIT_REQUEST_META_RETENTION_MONTHS = 6;

export function auditRequestMetaCutoff(now: Date = new Date()): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - AUDIT_REQUEST_META_RETENTION_MONTHS);
  return cutoff;
}

/**
 * Clears the IP address and user agent of audit entries older than the retention period. The
 * entry itself (who changed what, and when) is kept. Only rows that still hold one of the two
 * values are touched, so a run with nothing to clear costs a single indexed query.
 */
export async function purgeAuditRequestMeta(now: Date = new Date()): Promise<{ cleared: number }> {
  const { count } = await db.auditLog.updateMany({
    where: {
      createdAt: { lt: auditRequestMetaCutoff(now) },
      OR: [{ ipAddress: { not: null } }, { userAgent: { not: null } }],
    },
    data: { ipAddress: null, userAgent: null },
  });
  return { cleared: count };
}
