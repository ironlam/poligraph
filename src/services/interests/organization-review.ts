import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";
import type { OrganizationReviewOutcome } from "@/types/interests";
import { politiciansForActeurRefs } from "./detect-cited-organizations";

/**
 * Review of the dictionary of cited organisations. A reviewer ties a name found in amendments to
 * one organisation (from the HATVP directory, or created by hand with its SIREN when known), or
 * rejects it. Only then does the name show on the authors' profiles.
 *
 * Every decision writes an audit row and refreshes only the profiles of the authors who cite the
 * name, and only when the decision changes what those profiles show.
 */

export interface ReviewAuditContext {
  ipAddress: string | null;
  userAgent: string | null;
  userId: string;
}

export type ReviewOutcome = OrganizationReviewOutcome;

/** Ceiling of authors refreshed by one decision; past it the refresh becomes a reconcile anyway. */
const MAX_AUTHORS_PER_ALIAS = 2000;

async function authorsCiting(aliasId: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ ref: string }[]>(Prisma.sql`
    SELECT DISTINCT a."authorActeurRef" AS ref
    FROM "AmendmentOrganizationCitation" c
    JOIN "Amendment" a ON a."id" = c."amendmentId"
    WHERE c."aliasId" = ${aliasId} AND a."authorActeurRef" IS NOT NULL
    LIMIT ${MAX_AUTHORS_PER_ALIAS}
  `);
  return politiciansForActeurRefs(rows.map((r) => r.ref));
}

const SIREN = /^\d{9}$/;

export type AcceptAliasInput =
  /** An organisation already known, by its poligraphId ("OR-000123"). */
  | { aliasId: string; organizationPublicId: string }
  | { aliasId: string; newOrganization: { name: string; siren: string | null } };

export async function acceptOrganizationAlias(
  input: AcceptAliasInput,
  context: ReviewAuditContext
): Promise<ReviewOutcome> {
  const alias = await db.organizationAlias.findUnique({
    where: { id: input.aliasId },
    select: { id: true, label: true, status: true, organizations: { select: { id: true } } },
  });
  if (!alias) return { ok: false, message: "Nom introuvable." };

  let existingId: string | null = null;
  let newOrganization: { name: string; siren: string | null } | null = null;
  if ("organizationPublicId" in input) {
    const exists = await db.organization.findUnique({
      where: { publicId: input.organizationPublicId },
      select: { id: true },
    });
    if (!exists) return { ok: false, message: "Organisation introuvable." };
    existingId = exists.id;
    if (alias.status === "ACCEPTED" && alias.organizations.some((o) => o.id === existingId)) {
      return { ok: true, profilesToRefresh: 0 };
    }
  } else {
    const { name, siren } = input.newOrganization;
    if (siren && !SIREN.test(siren)) return { ok: false, message: "Le SIREN compte 9 chiffres." };
    if (siren) {
      const bySiren = await db.organization.findUnique({
        where: { nationalIdType_nationalId: { nationalIdType: "SIREN", nationalId: siren } },
        select: { id: true },
      });
      if (bySiren) {
        return { ok: false, message: "Une organisation porte déjà ce SIREN : choisissez-la." };
      }
    }
    newOrganization = { name, siren };
  }

  // One transaction: a created organisation never exists without the decision and its audit row.
  await db.$transaction(async (tx) => {
    let organizationId = existingId;
    if (newOrganization) {
      const created = await tx.organization.create({
        data: {
          name: newOrganization.name,
          ...(newOrganization.siren && {
            nationalIdType: "SIREN",
            nationalId: newOrganization.siren,
          }),
        },
        select: { id: true },
      });
      organizationId = created.id;
    }
    await tx.organizationAlias.update({
      where: { id: alias.id },
      data: {
        status: "ACCEPTED",
        reviewedAt: new Date(),
        reviewedBy: context.userId,
        organizations: { connect: { id: organizationId! } },
      },
    });
    await tx.auditLog.create({
      data: {
        ...context,
        action: "UPDATE",
        entityType: "OrganizationAlias",
        entityId: alias.id,
        changes: {
          before: { status: alias.status, organizationIds: alias.organizations.map((o) => o.id) },
          after: {
            status: "ACCEPTED",
            organizationId,
            ...(newOrganization && { createdOrganization: newOrganization }),
          },
        },
      },
    });
  });

  const politicianIds = await authorsCiting(alias.id);
  if (politicianIds.length > 0) {
    await requestProfileRefresh({ politicianIds }, "admin:organisation-acceptee");
  }
  return { ok: true, profilesToRefresh: politicianIds.length };
}

export async function rejectOrganizationAlias(
  aliasId: string,
  context: ReviewAuditContext
): Promise<ReviewOutcome> {
  const alias = await db.organizationAlias.findUnique({
    where: { id: aliasId },
    select: { id: true, status: true, organizations: { select: { id: true } } },
  });
  if (!alias) return { ok: false, message: "Nom introuvable." };
  if (alias.status === "REJECTED") return { ok: true, profilesToRefresh: 0 };

  await db.$transaction(async (tx) => {
    await tx.organizationAlias.update({
      where: { id: alias.id },
      data: {
        status: "REJECTED",
        reviewedAt: new Date(),
        reviewedBy: context.userId,
        organizations: { set: [] },
      },
    });
    await tx.auditLog.create({
      data: {
        ...context,
        action: "UPDATE",
        entityType: "OrganizationAlias",
        entityId: alias.id,
        changes: {
          before: { status: alias.status, organizationIds: alias.organizations.map((o) => o.id) },
          after: { status: "REJECTED" },
        },
      },
    });
  });

  // A pending name showed nowhere: rejecting it changes no profile.
  if (alias.status !== "ACCEPTED") return { ok: true, profilesToRefresh: 0 };
  const politicianIds = await authorsCiting(alias.id);
  if (politicianIds.length > 0) {
    await requestProfileRefresh({ politicianIds }, "admin:organisation-rejetee");
  }
  return { ok: true, profilesToRefresh: politicianIds.length };
}
