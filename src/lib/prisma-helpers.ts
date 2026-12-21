/**
 * Standard include for politician with current party
 */
export const POLITICIAN_WITH_PARTY_INCLUDE = {
  currentParty: true,
} as const;
// ============================================================================
// Sync Helpers
// ============================================================================

import { db } from "./db";
import { DataSource } from "../generated/prisma";

/**
 * Build a map of external IDs to politician IDs for fast lookup
 */
export async function buildExternalIdMap(source: DataSource): Promise<Map<string, string>> {
  const externalIds = await db.externalId.findMany({
    where: {
      source,
      politicianId: { not: null },
    },
    select: {
      externalId: true,
      politicianId: true,
    },
  });

  const map = new Map<string, string>();
  for (const ext of externalIds) {
    if (ext.politicianId) {
      map.set(ext.externalId, ext.politicianId);
    }
  }

  return map;
}

/**
 * Upsert an external ID for a politician. Returns whether a row was created or changed: a call
 * that finds the same row writes nothing.
 */
export async function upsertPoliticianExternalId(
  politicianId: string,
  source: DataSource,
  externalId: string,
  url?: string
): Promise<boolean> {
  const where = { source_externalId: { source, externalId } };
  const existing = await db.externalId.findUnique({
    where,
    select: { politicianId: true, url: true },
  });
  // Same row already stored: no write, so a sync run that changes nothing moves no `updatedAt`.
  if (
    existing &&
    existing.politicianId === politicianId &&
    (url === undefined || existing.url === url)
  ) {
    return false;
  }
  await db.externalId.upsert({
    where,
    create: {
      politicianId,
      source,
      externalId,
      url,
    },
    update: {
      politicianId,
      url,
    },
  });
  return true;
}

/**
 * Find a politician by external ID
 */
export async function findPoliticianByExternalId(
  source: DataSource,
  externalId: string
): Promise<string | null> {
  const ext = await db.externalId.findUnique({
    where: {
      source_externalId: {
        source,
        externalId,
      },
    },
    select: {
      politicianId: true,
    },
  });

  return ext?.politicianId ?? null;
}
