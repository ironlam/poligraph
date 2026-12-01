import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma";
import { db } from "@/lib/db";
import {
  PENDING_INVALIDATION_HASH,
  PROFILE_SNAPSHOT_VERSION,
  hashSerializedDocument,
  serializeProfileDocument,
  type PoliticianProfileDocument,
} from "./document";

/**
 * The database clock, truncated to the millisecond `builtAt` stores. Builds take their start
 * from here, so ordering between builds never depends on the clocks of the servers that ran
 * them, and the value read here is the one stored, exactly.
 */
export async function readDatabaseNow(): Promise<Date> {
  const rows = await db.$queryRaw<Array<{ now: Date }>>(
    Prisma.sql`SELECT date_trunc('milliseconds', clock_timestamp()) AS "now"`
  );
  return rows[0]!.now;
}

/**
 * Upserts the document unless the stored one was built later.
 *
 * `builtAt` is when the build started, so a slow build that read older data cannot overwrite a
 * faster one that started after it. `written` says whether a row was inserted or updated;
 * `inserted` whether no row existed before this write; `changed` whether its content hash differs
 * from the row it replaced, so a first insert is never a change. Callers that invalidate pages
 * must treat an insert as one too: a page cached while the politician was not public (a cached
 * `null`) has no row to compare against.
 *
 * The previous hash is read `FOR UPDATE` in the same transaction: a snapshot read could predate a
 * concurrent writer's commit, report "unchanged" against content that is no longer stored, and
 * skip an invalidation no later refresh would make up for.
 *
 * `contentUpdatedAt` is the date the profile and the sitemap show. It moves to `startedAt` on an
 * insert or when the content really differs, and is kept otherwise. `changed` compares against the
 * stored hash, PENDING_INVALIDATION_HASH included, so a deferred invalidation still happens; the
 * date compares against the hash of the stored data, so a deferral alone never makes the profile
 * look freshly modified.
 */
export async function writeProfileSnapshot(input: {
  politicianId: string;
  document: PoliticianProfileDocument;
  startedAt: Date;
}): Promise<{
  written: boolean;
  inserted: boolean;
  changed: boolean;
  /** The stored date after this call, when a row was written. */
  contentUpdatedAt: Date | null;
}> {
  const data = serializeProfileDocument(input.document);
  const contentHash = hashSerializedDocument(data);

  return db.$transaction(async (tx) => {
    // `data` only for a pending row: its real hash was replaced by the sentinel.
    const prev = await tx.$queryRaw<
      Array<{ contentHash: string; contentUpdatedAt: Date | null; pendingData: unknown }>
    >(Prisma.sql`
      SELECT "contentHash", "contentUpdatedAt",
        CASE WHEN "contentHash" = ${PENDING_INVALIDATION_HASH} THEN "data" END AS "pendingData"
      FROM "PoliticianProfileSnapshot"
      WHERE "politicianId" = ${input.politicianId}
      FOR UPDATE
    `);
    const before = prev[0];
    const previousContentHash =
      before === undefined
        ? null
        : before.contentHash === PENDING_INVALIDATION_HASH
          ? hashSerializedDocument(before.pendingData as Prisma.InputJsonValue)
          : before.contentHash;
    const contentUpdatedAt =
      previousContentHash === contentHash ? (before?.contentUpdatedAt ?? null) : input.startedAt;

    const up = await tx.$queryRaw<unknown[]>(Prisma.sql`
      INSERT INTO "PoliticianProfileSnapshot"
        ("id", "politicianId", "version", "data", "contentHash", "builtAt", "contentUpdatedAt")
      VALUES (
        ${randomUUID()},
        ${input.politicianId},
        ${PROFILE_SNAPSHOT_VERSION},
        ${JSON.stringify(data)}::jsonb,
        ${contentHash},
        ${input.startedAt}::timestamp,
        ${contentUpdatedAt}::timestamp
      )
      ON CONFLICT ("politicianId") DO UPDATE SET
        "version" = EXCLUDED."version",
        "data" = EXCLUDED."data",
        "contentHash" = EXCLUDED."contentHash",
        "builtAt" = EXCLUDED."builtAt",
        "contentUpdatedAt" = EXCLUDED."contentUpdatedAt"
      WHERE "PoliticianProfileSnapshot"."builtAt" < EXCLUDED."builtAt"
      RETURNING 1
    `);
    const written = up.length > 0;
    return {
      written,
      inserted: written && before === undefined,
      changed: written && before !== undefined && before.contentHash !== contentHash,
      contentUpdatedAt: written ? contentUpdatedAt : null,
    };
  });
}

// Defined next to the hash so the read-only audit can import it without a database client.
export { PENDING_INVALIDATION_HASH };

/**
 * Replaces the stored hash with PENDING_INVALIDATION_HASH, only while the row is still the one
 * written by the build that started at `builtAt`: a later build already compared against the
 * right hash and owns the invalidation. Returns whether the row was marked.
 */
export async function markProfileSnapshotPendingInvalidation(input: {
  politicianId: string;
  builtAt: Date;
}): Promise<boolean> {
  const count = await db.$executeRaw(Prisma.sql`
    UPDATE "PoliticianProfileSnapshot"
    SET "contentHash" = ${PENDING_INVALIDATION_HASH}
    WHERE "politicianId" = ${input.politicianId}
      AND "builtAt" = ${input.builtAt}::timestamp
  `);
  return count > 0;
}

/** Slug of the stored document, when one exists that was built before `before`. */
export async function readStoredProfileSlug(input: {
  politicianId: string;
  before: Date;
}): Promise<string | null> {
  const rows = await db.$queryRaw<Array<{ slug: string | null }>>(Prisma.sql`
    SELECT "data"->'identity'->>'slug' AS "slug" FROM "PoliticianProfileSnapshot"
    WHERE "politicianId" = ${input.politicianId}
      AND "builtAt" < ${input.before}::timestamp
  `);
  return rows[0]?.slug ?? null;
}

/**
 * Deletes the stored document unless a build that started at or after `before` wrote it.
 * Returns whether a row was deleted.
 */
export async function deleteProfileSnapshotBuiltBefore(input: {
  politicianId: string;
  before: Date;
}): Promise<boolean> {
  const count = await db.$executeRaw(Prisma.sql`
    DELETE FROM "PoliticianProfileSnapshot"
    WHERE "politicianId" = ${input.politicianId}
      AND "builtAt" < ${input.before}::timestamp
  `);
  return count > 0;
}
