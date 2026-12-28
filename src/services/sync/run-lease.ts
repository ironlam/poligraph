/**
 * One run of a job at a time, across processes: GitHub Actions workflows, Inngest functions and
 * scripts started by hand.
 *
 * A PostgreSQL session lock (`pg_try_advisory_lock`) cannot do this here: DATABASE_URL goes through
 * Supavisor in transaction mode, which hands each statement's transaction to whichever backend is
 * free. The lock lands on one backend, the unlock may run on another and fail, and a later run that
 * reaches the first backend takes the lock again as if it held it.
 *
 * A lease is a row instead, taken and renewed by single statements, so it works through any pooler.
 * It lives in SyncMetadata under `lease:<job>`: `cursor` names the holder, `lastSyncAt` is the last
 * renewal. A holder renews it while it works; a holder that dies stops renewing and the lease
 * expires after LEASE_TTL_MS, so a killed job never blocks the next one for long.
 */

import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("run-lease");

/** A lease nobody renewed for this long is free. Several renewals fit in it. */
export const LEASE_TTL_MS = 10 * 60 * 1000;
const RENEW_EVERY_MS = 2 * 60 * 1000;

function leaseKey(job: string): string {
  return `lease:${job}`;
}

/**
 * Take the lease when it is free or expired. One statement: two runs racing on it cannot both win,
 * since the conflicting update re-checks the expiry on the row it locks.
 */
export async function acquireLease(job: string, holder: string): Promise<boolean> {
  const ttlSeconds = LEASE_TTL_MS / 1000;
  const rows = await db.$queryRaw<{ cursor: string | null }[]>`
    INSERT INTO "SyncMetadata" ("id", "sourceKey", "cursor", "lastSyncAt", "createdAt", "updatedAt")
    VALUES (${randomUUID()}, ${leaseKey(job)}, ${holder}, now(), now(), now())
    ON CONFLICT ("sourceKey") DO UPDATE
      SET "cursor" = EXCLUDED."cursor", "lastSyncAt" = now(), "updatedAt" = now()
      WHERE "SyncMetadata"."lastSyncAt" IS NULL
         OR "SyncMetadata"."lastSyncAt" < now() - make_interval(secs => ${ttlSeconds}::double precision)
    RETURNING "cursor"`;
  return rows[0]?.cursor === holder;
}

async function renewLease(job: string, holder: string): Promise<void> {
  await db.$executeRaw`
    UPDATE "SyncMetadata" SET "lastSyncAt" = now(), "updatedAt" = now()
    WHERE "sourceKey" = ${leaseKey(job)} AND "cursor" = ${holder}`;
}

async function releaseLease(job: string, holder: string): Promise<void> {
  await db.$executeRaw`
    UPDATE "SyncMetadata" SET "lastSyncAt" = NULL, "cursor" = NULL, "updatedAt" = now()
    WHERE "sourceKey" = ${leaseKey(job)} AND "cursor" = ${holder}`;
}

/**
 * Run `callback` while holding the lease of `job`. Returns null, without running it, when another
 * run holds the lease.
 */
export async function withRunLease<T>(job: string, callback: () => Promise<T>): Promise<T | null> {
  const holder = randomUUID();
  if (!(await acquireLease(job, holder))) return null;

  const renewal = setInterval(() => {
    renewLease(job, holder).catch((error) => log.warn(`Bail non renouvelé (${job})`, { error }));
  }, RENEW_EVERY_MS);
  // A pending renewal must not keep a finished script alive.
  renewal.unref();

  try {
    return await callback();
  } finally {
    clearInterval(renewal);
    await releaseLease(job, holder).catch((error) =>
      log.warn(`Bail non libéré (${job}) : il expirera seul`, { error })
    );
  }
}
