import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import {
  CITATION_PREFILTER_SQL_PATTERN,
  extractCitedOrganizations,
} from "@/lib/interests/organization-names";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";

/**
 * Finds, in the exposés sommaires of AN amendments, the organisations the author says the
 * amendment was worked on with ("cet amendement a été travaillé avec la FNSEA").
 *
 * - A name never seen before becomes a PENDING dictionary entry and publishes nothing.
 * - Citations are recomputed by difference: an unchanged exposé writes nothing, a citation whose
 *   sentence left the exposé is removed.
 * - Profiles are refreshed only for authors whose published list can change, that is through an
 *   entry a reviewer accepted.
 *
 * Amendments are read in batches by id, behind a SQL prefilter, so a run never loads the whole
 * table (160,000 rows on 2027-01-01, about 2,000 past the prefilter).
 */

/** Amendments read per query. */
export const DETECTION_BATCH_SIZE = 1000;
/** Ceiling of dictionary entries loaded in memory; past it the run stops rather than go unbounded. */
export const MAX_DICTIONARY_ENTRIES = 50_000;

export interface DetectCitedOrganizationsResult {
  amendmentsScanned: number;
  amendmentsWithCitation: number;
  aliasesCreated: number;
  citationsCreated: number;
  citationsRemoved: number;
  /** Citations kept whose quoted sentence changed (shown in the review screen only). */
  excerptsUpdated: number;
  profilesToRefresh: number;
}

type AmendmentRow = { id: string; summary: string | null; authorActeurRef: string | null };

/** Politician ids behind AN author identifiers ("PA1008"). */
export async function politiciansForActeurRefs(refs: Iterable<string>): Promise<string[]> {
  const list = [...new Set(refs)];
  if (list.length === 0) return [];
  const rows = await db.externalId.findMany({
    where: { source: "ASSEMBLEE_NATIONALE", externalId: { in: list } },
    select: { politicianId: true },
  });
  return [...new Set(rows.flatMap((r) => (r.politicianId ? [r.politicianId] : [])))];
}

/** Ceiling of authors refreshed after a change to organisations; past it, a reconcile runs anyway. */
const MAX_REFRESHED_AUTHORS = 5000;

/** Politicians whose profile shows one of these organisations (through an accepted name). */
export async function politiciansCitingOrganizations(organizationIds: string[]): Promise<string[]> {
  if (organizationIds.length === 0) return [];
  const rows = await db.$queryRaw<{ ref: string }[]>(Prisma.sql`
    SELECT DISTINCT a."authorActeurRef" AS ref
    FROM "_OrganizationToOrganizationAlias" oa
    JOIN "OrganizationAlias" al ON al."id" = oa."B" AND al."status" = 'ACCEPTED'
    JOIN "AmendmentOrganizationCitation" c ON c."aliasId" = al."id"
    JOIN "Amendment" a ON a."id" = c."amendmentId"
    WHERE oa."A" IN (${Prisma.join(organizationIds)}) AND a."authorActeurRef" IS NOT NULL
    LIMIT ${MAX_REFRESHED_AUTHORS}
  `);
  return politiciansForActeurRefs(rows.map((r) => r.ref));
}

export async function detectCitedOrganizations({
  dryRun = false,
}: { dryRun?: boolean } = {}): Promise<DetectCitedOrganizationsResult> {
  const aliases = await db.organizationAlias.findMany({
    select: { id: true, normalized: true, status: true },
    take: MAX_DICTIONARY_ENTRIES + 1,
  });
  if (aliases.length > MAX_DICTIONARY_ENTRIES) {
    throw new Error(`Dictionnaire au-delà de ${MAX_DICTIONARY_ENTRIES} entrées : lecture arrêtée`);
  }
  const aliasByNormalized = new Map(aliases.map((a) => [a.normalized, a]));
  const acceptedAliasIds = new Set(aliases.filter((a) => a.status === "ACCEPTED").map((a) => a.id));

  const result: DetectCitedOrganizationsResult = {
    amendmentsScanned: 0,
    amendmentsWithCitation: 0,
    aliasesCreated: 0,
    citationsCreated: 0,
    citationsRemoved: 0,
    excerptsUpdated: 0,
    profilesToRefresh: 0,
  };
  const seenAmendments = new Set<string>();
  const refreshActeurRefs = new Set<string>();

  let cursor = "";
  for (;;) {
    const batch = await db.$queryRaw<AmendmentRow[]>(Prisma.sql`
      SELECT "id", "summary", "authorActeurRef" FROM "Amendment"
      WHERE "chamber" = 'AN' AND "id" > ${cursor}
        AND "summary" ~* ${CITATION_PREFILTER_SQL_PATTERN}
      ORDER BY "id" ASC
      LIMIT ${DETECTION_BATCH_SIZE}
    `);
    if (batch.length === 0) break;
    cursor = batch[batch.length - 1]!.id;
    result.amendmentsScanned += batch.length;

    const existing = await db.amendmentOrganizationCitation.findMany({
      where: { amendmentId: { in: batch.map((a) => a.id) } },
      select: { id: true, amendmentId: true, aliasId: true, excerpt: true },
    });
    const existingByAmendment = new Map<string, typeof existing>();
    for (const c of existing) {
      const list = existingByAmendment.get(c.amendmentId) ?? [];
      list.push(c);
      existingByAmendment.set(c.amendmentId, list);
    }

    for (const amendment of batch) {
      const candidates = extractCitedOrganizations(amendment.summary);
      const before = existingByAmendment.get(amendment.id) ?? [];
      if (candidates.length === 0 && before.length === 0) continue;
      seenAmendments.add(amendment.id);
      if (candidates.length > 0) result.amendmentsWithCitation++;

      const wanted = new Map<string, string>(); // aliasId -> excerpt
      for (const candidate of candidates) {
        let alias = aliasByNormalized.get(candidate.normalized);
        if (!alias) {
          result.aliasesCreated++;
          alias = dryRun
            ? {
                id: `dry:${candidate.normalized}`,
                normalized: candidate.normalized,
                status: "PENDING",
              }
            : await db.organizationAlias.upsert({
                where: { normalized: candidate.normalized },
                create: { normalized: candidate.normalized, label: candidate.label },
                update: {},
                select: { id: true, normalized: true, status: true },
              });
          aliasByNormalized.set(candidate.normalized, alias);
        }
        wanted.set(alias.id, candidate.excerpt);
      }

      const stale = before.filter((c) => !wanted.has(c.aliasId));
      const beforeAliasIds = new Set(before.map((c) => c.aliasId));
      const fresh = [...wanted].filter(([aliasId]) => !beforeAliasIds.has(aliasId));
      // Same organisation, rewritten sentence: the quote is updated, no profile changes.
      const rewritten = before.filter(
        (c) => wanted.has(c.aliasId) && wanted.get(c.aliasId) !== c.excerpt
      );
      result.excerptsUpdated += rewritten.length;
      if (!dryRun) {
        for (const c of rewritten) {
          await db.amendmentOrganizationCitation.update({
            where: { id: c.id },
            data: { excerpt: wanted.get(c.aliasId)! },
          });
        }
      }
      if (stale.length === 0 && fresh.length === 0) continue;

      result.citationsRemoved += stale.length;
      result.citationsCreated += fresh.length;
      const touchesPublished =
        stale.some((c) => acceptedAliasIds.has(c.aliasId)) ||
        fresh.some(([aliasId]) => acceptedAliasIds.has(aliasId));
      if (touchesPublished && amendment.authorActeurRef)
        refreshActeurRefs.add(amendment.authorActeurRef);
      if (dryRun) continue;
      if (stale.length > 0) {
        await db.amendmentOrganizationCitation.deleteMany({
          where: { id: { in: stale.map((c) => c.id) } },
        });
      }
      if (fresh.length > 0) {
        await db.amendmentOrganizationCitation.createMany({
          data: fresh.map(([aliasId, excerpt]) => ({
            amendmentId: amendment.id,
            aliasId,
            excerpt,
          })),
          skipDuplicates: true,
        });
      }
    }
    if (batch.length < DETECTION_BATCH_SIZE) break;
  }

  // Citations of amendments no longer past the prefilter (exposé rewritten, amendment gone from AN
  // data): the amendments that carry one are few, so they are read whole and compared in memory.
  const cited = await db.amendmentOrganizationCitation.findMany({
    select: { id: true, aliasId: true, amendment: { select: { id: true, authorActeurRef: true } } },
  });
  const orphans = cited.filter((c) => !seenAmendments.has(c.amendment.id));
  if (orphans.length > 0) {
    result.citationsRemoved += orphans.length;
    for (const c of orphans) {
      if (acceptedAliasIds.has(c.aliasId) && c.amendment.authorActeurRef) {
        refreshActeurRefs.add(c.amendment.authorActeurRef);
      }
    }
    if (!dryRun) {
      await db.amendmentOrganizationCitation.deleteMany({
        where: { id: { in: orphans.map((c) => c.id) } },
      });
    }
  }

  const politicianIds = await politiciansForActeurRefs(refreshActeurRefs);
  result.profilesToRefresh = politicianIds.length;
  if (!dryRun && politicianIds.length > 0) {
    await requestProfileRefresh({ politicianIds }, "sync:organisations-citees");
  }
  return result;
}
