import { db } from "@/lib/db";
import { streamHatvpRegistryEntries } from "@/lib/api/interests-sources";
import {
  assertRegistryShape,
  organizationDisplayName,
  toRegistryOrganization,
  type RegistryOrganization,
} from "@/lib/interests/hatvp-registry";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";
import { politiciansCitingOrganizations } from "./detect-cited-organizations";
import {
  budgetDossierYear,
  CURRENT_LEGISLATURE_START,
  linkActivityToDossier,
  textNumberKey,
  type DossierLinkIndex,
} from "@/lib/interests/dossier-link";

/**
 * Imports the HATVP directory of interest representatives.
 *
 * Every organisation of the directory is kept (matched on its national identifier, never on its
 * name), so a reviewer of the dictionary can tie a name cited in an amendment to it. An activity
 * is kept only when `linkActivityToDossier` ties it to a dossier.
 *
 * Writes by difference: a second run on the same file writes nothing and reports no change.
 * Nothing is deleted: an organisation or activity gone from the file is dated. The run writes
 * nothing at all when the file looks truncated or reshaped (`assertRegistryShape`).
 */

export interface SyncHatvpRegistryResult {
  organizationsRead: number;
  invalidEntries: number;
  organizationsCreated: number;
  organizationsUpdated: number;
  organizationsGone: number;
  activitiesLinked: number;
  activitiesCreated: number;
  activitiesUpdated: number;
  activitiesGone: number;
  /** Dossiers whose list of organisations changed: the dossier pages to refresh. */
  changedDossierIds: string[];
  /** Profiles refreshed because an organisation they cite was renamed (or its shown label changed). */
  profilesToRefresh: number;
}

export async function loadDossierLinkIndex(): Promise<DossierLinkIndex> {
  // Bounded: the budget dossiers and the current legislature's AN texts (about 2,000 rows).
  const dossiers = await db.legislativeDossier.findMany({
    where: {
      OR: [
        { title: { startsWith: "Projet de loi de finances pour", mode: "insensitive" } },
        { title: { startsWith: "Projet de loi de financement de la s", mode: "insensitive" } },
        { documentExternalId: { contains: "ANR5L17B" } },
      ],
    },
    select: { id: true, title: true, documentExternalId: true, filingDate: true },
    orderBy: { filingDate: "asc" },
  });
  const financeByYear = new Map<number, string>();
  const socialSecurityByYear = new Map<number, string>();
  const byTextNumber = new Map<string, string>();
  for (const d of dossiers) {
    const budget = budgetDossierYear(d.title);
    if (budget?.kind === "finance") financeByYear.set(budget.year, d.id);
    if (budget?.kind === "socialSecurity") socialSecurityByYear.set(budget.year, d.id);
    const key = textNumberKey(d.documentExternalId);
    if (key) byTextNumber.set(key, d.id);
  }
  return {
    financeByYear,
    socialSecurityByYear,
    byTextNumber,
    legislatureStart: CURRENT_LEGISLATURE_START,
  };
}

function sameDate(a: Date | null, b: Date | null): boolean {
  return (a?.getTime() ?? null) === (b?.getTime() ?? null);
}

export async function syncHatvpRegistry(
  { dryRun = false }: { dryRun?: boolean } = {},
  entries: AsyncIterable<unknown> = streamHatvpRegistryEntries()
): Promise<SyncHatvpRegistryResult> {
  const index = await loadDossierLinkIndex();

  // Read the whole file first: nothing is written before its shape has been checked.
  const organizations = new Map<string, RegistryOrganization>();
  let read = 0;
  let invalid = 0;
  let activitiesRead = 0;
  for await (const raw of entries) {
    read++;
    const org = toRegistryOrganization(raw);
    if (!org) {
      invalid++;
      continue;
    }
    activitiesRead += org.activities.length;
    // Only the links are kept in memory, never the whole text of unlinked activities.
    org.activities = org.activities.filter(
      (a) =>
        linkActivityToDossier(a.object, { start: a.exerciseStart, end: a.exerciseEnd }, index) !==
        null
    );
    organizations.set(`${org.nationalIdType}:${org.nationalId}`, org);
  }

  const stored = await db.organization.findMany({
    where: { inHatvpRegistry: true },
    select: {
      id: true,
      nationalIdType: true,
      nationalId: true,
      name: true,
      hatvpCategory: true,
      hatvpFirstPublishedAt: true,
      hatvpGoneAt: true,
    },
  });
  const storedByKey = new Map(stored.map((o) => [`${o.nationalIdType}:${o.nationalId}`, o]));
  const goneOrganizations = stored.filter(
    (o) => o.hatvpGoneAt === null && !organizations.has(`${o.nationalIdType}:${o.nationalId}`)
  );
  assertRegistryShape({
    seen: read,
    invalid,
    activities: activitiesRead,
    known: stored.length,
    gone: goneOrganizations.length,
  });

  const result: SyncHatvpRegistryResult = {
    organizationsRead: read,
    invalidEntries: invalid,
    organizationsCreated: 0,
    organizationsUpdated: 0,
    organizationsGone: goneOrganizations.length,
    activitiesLinked: 0,
    activitiesCreated: 0,
    activitiesUpdated: 0,
    activitiesGone: 0,
    changedDossierIds: [],
    profilesToRefresh: 0,
  };
  // Organisations whose displayed name changed: their dossiers and citing profiles are refreshed.
  const renamed: string[] = [];
  const changedDossiers = new Set<string>();

  // Organisations an existing row may also carry (named in an amendment, accepted by a reviewer
  // with a SIREN): the directory entry joins that row instead of duplicating it.
  // Bounded by the organisations reviewers created by hand (tens to hundreds).
  const unflagged = await db.organization.findMany({
    where: { inHatvpRegistry: false },
    select: { id: true, nationalIdType: true, nationalId: true },
  });
  const unflaggedByKey = new Map(
    unflagged
      .filter((o) => o.nationalIdType && o.nationalId)
      .map((o) => [`${o.nationalIdType}:${o.nationalId}`, o.id])
  );

  const idByKey = new Map<string, string>();
  const toCreate: RegistryOrganization[] = [];
  for (const [key, org] of organizations) {
    const prev = storedByKey.get(key);
    const data = {
      name: org.name,
      hatvpCategory: org.category,
      hatvpFirstPublishedAt: org.firstPublishedAt,
      hatvpGoneAt: null,
      inHatvpRegistry: true,
    };
    if (prev) {
      idByKey.set(key, prev.id);
      const differs =
        prev.name !== org.name ||
        prev.hatvpCategory !== org.category ||
        !sameDate(prev.hatvpFirstPublishedAt, org.firstPublishedAt) ||
        prev.hatvpGoneAt !== null;
      if (!differs) continue;
      result.organizationsUpdated++;
      // A withheld name ("[ND]") is shown by its category: a new category is a new label.
      const shownBefore = organizationDisplayName(prev.name, prev.hatvpCategory);
      if (
        prev.name !== org.name ||
        shownBefore !== organizationDisplayName(org.name, org.category)
      ) {
        renamed.push(prev.id);
      }
      if (!dryRun) await db.organization.update({ where: { id: prev.id }, data });
      continue;
    }
    const existingId = unflaggedByKey.get(key);
    if (existingId) {
      idByKey.set(key, existingId);
      result.organizationsUpdated++;
      if (!dryRun) await db.organization.update({ where: { id: existingId }, data });
      continue;
    }
    toCreate.push(org);
  }
  result.organizationsCreated = toCreate.length;
  if (!dryRun && toCreate.length > 0) {
    await db.organization.createMany({
      data: toCreate.map((org) => ({
        name: org.name,
        nationalIdType: org.nationalIdType,
        nationalId: org.nationalId,
        hatvpCategory: org.category,
        hatvpFirstPublishedAt: org.firstPublishedAt,
        inHatvpRegistry: true,
      })),
      skipDuplicates: true,
    });
    const created = await db.organization.findMany({
      where: {
        inHatvpRegistry: true,
        nationalId: { in: toCreate.map((o) => o.nationalId) },
      },
      select: { id: true, nationalIdType: true, nationalId: true },
    });
    for (const o of created) idByKey.set(`${o.nationalIdType}:${o.nationalId}`, o.id);
  }

  const now = new Date();
  if (!dryRun && goneOrganizations.length > 0) {
    await db.organization.updateMany({
      where: { id: { in: goneOrganizations.map((o) => o.id) } },
      data: { hatvpGoneAt: now },
    });
  }

  // Activities: bounded by the linked ones (about 7,000 on 2027-01-01).
  const storedActivities = await db.interestActivity.findMany({
    select: {
      id: true,
      ficheId: true,
      organizationId: true,
      object: true,
      publishedAt: true,
      exerciseStart: true,
      exerciseEnd: true,
      dossierId: true,
      linkRule: true,
      goneAt: true,
    },
  });
  const activityByFiche = new Map(storedActivities.map((a) => [a.ficheId, a]));
  const seenFiches = new Set<string>();
  for (const [key, org] of organizations) {
    const organizationId = idByKey.get(key);
    for (const a of org.activities) {
      const link = linkActivityToDossier(
        a.object,
        { start: a.exerciseStart, end: a.exerciseEnd },
        index
      );
      if (!link || seenFiches.has(a.ficheId)) continue;
      seenFiches.add(a.ficheId);
      result.activitiesLinked++;
      const prev = activityByFiche.get(a.ficheId);
      const data = {
        object: a.object,
        publishedAt: a.publishedAt,
        exerciseStart: a.exerciseStart,
        exerciseEnd: a.exerciseEnd,
        dossierId: link.dossierId,
        linkRule: link.rule,
        goneAt: null,
      };
      if (!prev) {
        result.activitiesCreated++;
        changedDossiers.add(link.dossierId);
        // In a dry run a new organisation has no id yet: the count is what matters.
        if (!dryRun && organizationId) {
          await db.interestActivity.create({
            data: { ficheId: a.ficheId, organizationId, ...data },
          });
        }
        continue;
      }
      const differs =
        prev.object !== a.object ||
        prev.dossierId !== link.dossierId ||
        prev.linkRule !== link.rule ||
        (organizationId !== undefined && prev.organizationId !== organizationId) ||
        !sameDate(prev.publishedAt, a.publishedAt) ||
        !sameDate(prev.exerciseStart, a.exerciseStart) ||
        !sameDate(prev.exerciseEnd, a.exerciseEnd) ||
        prev.goneAt !== null;
      if (!differs) continue;
      result.activitiesUpdated++;
      if (prev.dossierId) changedDossiers.add(prev.dossierId);
      changedDossiers.add(link.dossierId);
      if (!dryRun) {
        await db.interestActivity.update({
          where: { id: prev.id },
          data: { ...data, ...(organizationId && { organizationId }) },
        });
      }
    }
  }
  const goneActivities = storedActivities.filter(
    (a) => a.goneAt === null && !seenFiches.has(a.ficheId)
  );
  result.activitiesGone = goneActivities.length;
  for (const a of goneActivities) if (a.dossierId) changedDossiers.add(a.dossierId);
  if (!dryRun && goneActivities.length > 0) {
    await db.interestActivity.updateMany({
      where: { id: { in: goneActivities.map((a) => a.id) } },
      data: { goneAt: now },
    });
  }

  if (renamed.length > 0) {
    const shown = await db.interestActivity.findMany({
      where: { organizationId: { in: renamed }, goneAt: null },
      select: { dossierId: true },
      distinct: ["dossierId"],
    });
    for (const a of shown) if (a.dossierId) changedDossiers.add(a.dossierId);
    const politicianIds = await politiciansCitingOrganizations(renamed);
    result.profilesToRefresh = politicianIds.length;
    if (!dryRun && politicianIds.length > 0) {
      await requestProfileRefresh({ politicianIds }, "sync:hatvp-repertoire");
    }
  }

  result.changedDossierIds = [...changedDossiers];
  return result;
}
