import { db } from "@/lib/db";
import { getElectionIdBySlug } from "@/lib/elections/election-id";
import { confirmedNow } from "@/lib/mandates/confirmation";
import { generateSlug } from "@/lib/utils";
import { MandateType, DataSource, Chamber } from "@/generated/prisma";
import { SenateurAPI, SenatSyncResult } from "./types";
import { politicianService } from "@/services/politician";
import { SENATE_GROUPS, type ParliamentaryGroupConfig } from "@/config/parliamentaryGroups";
import { findDepartmentCode } from "@/config/departments";
import { parseSenateSeries, getSeriesTermStart } from "@/config/senatoriales";
import { HTTPClient } from "@/lib/api/http-client";
import { SENAT_RATE_LIMIT_MS } from "@/config/rate-limits";
import { upsertPoliticianExternalId } from "@/lib/prisma-helpers";
import { shouldUpdatePhoto } from "@/config/photos";
import {
  findUnknownMatricules,
  mapUnknownMatricule,
  keepExistingStartDate,
  pickSenateMandateToUpdate,
  SENATE_TERM_2026_START,
  UnknownSenateMatriculesError,
  type Elected2026,
} from "./senate-unknown-matricules";
import { syncSenateGroupPresidencies } from "./group-presidencies";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("senateurs");

const client = new HTTPClient({ rateLimitMs: SENAT_RATE_LIMIT_MS });

export const SENAT_API_URL = "https://www.senat.fr/api-senat/senateurs.json";

/**
 * Fetch senators from senat.fr API
 */
async function fetchSenatAPI(): Promise<SenateurAPI[]> {
  log.info(`Fetching senators from: ${SENAT_API_URL}`);

  const { data } = await client.get<SenateurAPI[]>(SENAT_API_URL);
  log.info(`Parsed ${data.length} senators from senat.fr`);
  return data;
}

/**
 * Sync parliamentary groups from senators data.
 *
 * Creates/updates ParliamentaryGroup records (not Party records).
 * Resolves the real party via the config's partyWikidataId.
 */
async function syncSenateParliamentaryGroups(senators: SenateurAPI[]): Promise<{
  groupsCreated: number;
  groupsUpdated: number;
  codeToGroupId: Map<string, string>;
  codeToPartyId: Map<string, string | null>;
}> {
  const uniqueGroups = new Map<string, { code: string; libelle: string }>();

  // Extract unique groups
  for (const sen of senators) {
    if (sen.groupe?.code && !uniqueGroups.has(sen.groupe.code)) {
      uniqueGroups.set(sen.groupe.code, sen.groupe);
    }
  }

  let groupsCreated = 0;
  let groupsUpdated = 0;
  const codeToGroupId = new Map<string, string>();
  const codeToPartyId = new Map<string, string | null>();

  for (const [code, groupe] of uniqueGroups) {
    const config: ParliamentaryGroupConfig | undefined = SENATE_GROUPS[code];
    const groupCode = config?.code || code;
    const groupName = config?.name || groupe.libelle;

    // 1. Upsert parliamentary group
    const slug = `${groupCode.toLowerCase()}-senat`;
    const groupData = {
      name: groupName,
      shortName: config?.shortName || null,
      color: config?.color || "#888888",
      chamber: Chamber.SENAT,
      politicalPosition: config?.politicalPosition || null,
      wikidataId: config?.wikidataId || null,
      slug,
    };

    let group = await db.parliamentaryGroup.findUnique({
      where: { code_chamber: { code: groupCode, chamber: Chamber.SENAT } },
    });

    if (group) {
      group = await db.parliamentaryGroup.update({
        where: { id: group.id },
        data: groupData,
      });
      groupsUpdated++;
    } else {
      group = await db.parliamentaryGroup.create({
        data: { code: groupCode, ...groupData },
      });
      groupsCreated++;
    }

    codeToGroupId.set(code, group.id);

    // 2. Resolve real party via defaultPartyId or Wikidata lookup
    let realPartyId: string | null = group.defaultPartyId;

    if (!realPartyId && config?.partyWikidataId) {
      const extId = await db.externalId.findFirst({
        where: {
          source: DataSource.WIKIDATA,
          externalId: config.partyWikidataId,
          partyId: { not: null },
        },
        select: { partyId: true },
      });
      realPartyId = extId?.partyId ?? null;

      if (realPartyId) {
        await db.parliamentaryGroup.update({
          where: { id: group.id },
          data: { defaultPartyId: realPartyId },
        });
      }
    }

    codeToPartyId.set(code, realPartyId);
  }

  return { groupsCreated, groupsUpdated, codeToGroupId, codeToPartyId };
}

/**
 * Sync a single senator
 */
async function syncSenator(
  sen: SenateurAPI,
  groupMap: Map<string, string>,
  partyMap: Map<string, string | null>
): Promise<"created" | "updated" | "skipped" | "error"> {
  try {
    const slug = generateSlug(`${sen.prenom}-${sen.nom}`);
    const fullName = `${sen.prenom} ${sen.nom}`;
    const partyId = sen.groupe?.code ? (partyMap.get(sen.groupe.code) ?? null) : null;
    const groupId = sen.groupe?.code ? groupMap.get(sen.groupe.code) || null : null;

    // Renewal series, straight from the Senate API. Authoritative: neither the
    // start date nor the department can stand in for it.
    const senateSeries = parseSenateSeries(sen.serie);

    // The Senate API carries no individual start date: a new mandate starts on the
    // day its series last took office. Approximate by construction, and wrong for
    // anyone who took over mid-cycle, which is why `audit:senateurs-series` reports
    // on it. An existing mandate keeps its stored date (see below).
    const mandateStart: Date | null = senateSeries ? getSeriesTermStart(senateSeries) : null;

    // Photo URL from senat.fr (urlAvatar is a relative path like /senimg/xxx.jpg)
    const rawAvatar = sen.urlAvatar || `/senateur/${sen.matricule}/photo.jpg`;
    const photoUrl = rawAvatar.startsWith("http") ? rawAvatar : `https://www.senat.fr${rawAvatar}`;

    // Senator by Senate matricule only; unknown matricules were mapped or skipped upstream
    const existingByExtId = await db.externalId.findUnique({
      where: {
        source_externalId: {
          source: DataSource.SENAT,
          externalId: sen.matricule,
        },
      },
      include: { politician: { include: { mandates: true } } },
    });

    const existing = existingByExtId?.politician;

    const politicianData = {
      slug,
      civility: sen.civilite || null,
      firstName: sen.prenom,
      lastName: sen.nom,
      fullName,
      photoUrl,
      photoSource: "senat",
    };

    const mandateData = {
      type: MandateType.SENATEUR,
      title:
        `${sen.feminise ? "Sénatrice" : "Sénateur"} ${sen.circonscription?.libelle || ""}`.trim(),
      institution: "Sénat",
      constituency: sen.circonscription?.libelle || null,
      departmentCode: sen.circonscription?.libelle
        ? findDepartmentCode(sen.circonscription.libelle)
        : null,
      senateSeries,
      startDate: mandateStart || new Date(),
      isCurrent: true,
      lastConfirmedAt: confirmedNow(),
      source: DataSource.SENAT,
      sourceUrl: sen.url
        ? `https://www.senat.fr${sen.url}`
        : `https://www.senat.fr/senateur/${sen.matricule}/`,
      officialUrl: sen.url
        ? `https://www.senat.fr${sen.url}`
        : `https://www.senat.fr/senateur/${sen.matricule}/`,
      externalId: `senat-${sen.matricule}`,
    };

    // Decided before any write: a senator whose only Senate mandate is closed is left
    // untouched, so neither the mandate nor the record (party, photo) moves.
    const mandateDecision = existing
      ? pickSenateMandateToUpdate(existing.mandates, `senat-${sen.matricule}`)
      : null;
    if (mandateDecision?.kind === "skip") return "skipped";

    if (existing) {
      // Update politician (preserve existing data if new data is empty)
      await db.politician.update({
        where: { id: existing.id },
        data: {
          ...politicianData,
          // Only update photo if current photo is not from a higher priority source
          ...(shouldUpdatePhoto(existing.photoSource, "senat")
            ? { photoUrl: politicianData.photoUrl, photoSource: politicianData.photoSource }
            : {}),
        },
      });

      // Update party affiliation via service (real party, not group)
      // Skip if group is transpartisan (partyId null) and politician already has a party
      if (partyId || !existing.currentPartyId) {
        await politicianService.setCurrentParty(existing.id, partyId);
      }

      // Upsert external ID
      await upsertExternalIds(existing.id, sen.matricule);

      if (mandateDecision?.kind === "update") {
        const existingMandate = mandateDecision.mandate;
        // Keep the stored start date without an API date (the series fallback would
        // overwrite a remplaçant's accurate one), and never move a 2026 term back.
        const updateData = { ...mandateData };
        if (existingMandate.startDate && keepExistingStartDate(existingMandate.startDate, null)) {
          updateData.startDate = existingMandate.startDate;
        }
        await db.mandate.update({
          where: { id: existingMandate.id },
          data: {
            ...updateData,
            parliamentaryData: groupId
              ? {
                  upsert: {
                    create: { parliamentaryGroupId: groupId },
                    update: { parliamentaryGroupId: groupId },
                  },
                }
              : undefined,
          },
        });
      } else {
        await db.mandate.create({
          data: {
            ...mandateData,
            politicianId: existing.id,
            parliamentaryData: groupId ? { create: { parliamentaryGroupId: groupId } } : undefined,
          },
        });
      }

      return "updated";
    } else {
      // Create new politician
      const newPolitician = await db.politician.create({
        data: {
          ...politicianData,
          mandates: {
            create: {
              ...mandateData,
              parliamentaryData: groupId
                ? { create: { parliamentaryGroupId: groupId } }
                : undefined,
            },
          },
        },
      });

      // Set party affiliation via service (creates PartyMembership)
      await politicianService.setCurrentParty(newPolitician.id, partyId);

      await upsertExternalIds(newPolitician.id, sen.matricule);
      return "created";
    }
  } catch (error) {
    log.error(`Error syncing senator ${sen.prenom} ${sen.nom}`, { error });
    return "error";
  }
}

/**
 * Upsert external IDs for a senator
 */
async function upsertExternalIds(politicianId: string, matricule: string): Promise<void> {
  // Sénat ID
  await upsertPoliticianExternalId(
    politicianId,
    DataSource.SENAT,
    matricule,
    `https://www.senat.fr/senateur/${matricule}/`
  );
}

/**
 * Attach each matricule unknown to the base to its person elected in 2026, by creating the
 * SENAT external id, and return those that could not be attached.
 */
export async function mapUnknownSenators(
  senators: SenateurAPI[]
): Promise<Array<{ matricule: string; name: string }>> {
  const known = new Set(
    (
      await db.externalId.findMany({
        where: { source: DataSource.SENAT },
        select: { externalId: true },
      })
    ).map((e) => e.externalId)
  );
  const unknown = new Set(
    findUnknownMatricules(
      senators.map((s) => s.matricule),
      known
    )
  );
  if (unknown.size === 0) return [];

  // Without the election there is nobody to attach to: every unknown matricule must come back
  // unresolved, never an empty list, which the caller reads as "all attached" before it creates
  // politicians and closes outgoing mandates.
  const electionId = await getElectionIdBySlug("senatoriales-2026");
  const candidacies =
    electionId === null
      ? []
      : await db.candidacy.findMany({
          where: { electionId, isElected: true },
          take: 200,
          select: {
            politicianId: true,
            candidateName: true,
            constituencyCode: true,
            politician: {
              select: {
                mandates: {
                  where: {
                    type: MandateType.SENATEUR,
                    isCurrent: true,
                    startDate: { gte: SENATE_TERM_2026_START },
                  },
                  select: { id: true },
                },
              },
            },
          },
        });
  const elected2026: Elected2026[] = candidacies.map((c) => ({
    politicianId: c.politicianId,
    name: c.candidateName,
    constituencyCode: c.constituencyCode ?? "",
    hasOpenedTerm: (c.politician?.mandates.length ?? 0) > 0,
  }));

  const unresolved: Array<{ matricule: string; name: string }> = [];
  for (const sen of senators.filter((s) => unknown.has(s.matricule))) {
    const departmentCode = sen.circonscription?.libelle
      ? findDepartmentCode(sen.circonscription.libelle)
      : null;
    const mapping = mapUnknownMatricule(
      { matricule: sen.matricule, prenom: sen.prenom, nom: sen.nom, departmentCode },
      elected2026
    );
    if ("politicianId" in mapping) {
      await upsertPoliticianExternalId(
        mapping.politicianId,
        DataSource.SENAT,
        sen.matricule,
        `https://www.senat.fr/senateur/${sen.matricule}/`
      );
    } else {
      unresolved.push({
        matricule: sen.matricule,
        name: `${sen.prenom} ${sen.nom} (${mapping.reason})`,
      });
    }
  }
  return unresolved;
}

/**
 * Main sync function - imports/updates all senators
 */
export async function syncSenateurs(): Promise<SenatSyncResult> {
  const result: SenatSyncResult = {
    success: false,
    groupsCreated: 0,
    groupsUpdated: 0,
    senatorsCreated: 0,
    senatorsUpdated: 0,
    groupPresidenciesWritten: 0,
    errors: [],
  };

  try {
    log.info("Starting senators sync...");

    // 1. Fetch senators from the Senate API
    const senators = await fetchSenatAPI();

    // 1b. Map every matricule we do not know to a person elected on 27 September 2026,
    // never by name alone across the base: syncSenator() no longer has a name fallback, and a
    // homonym elsewhere (a mayor, a former MP) must not receive the mandate. A senator that
    // cannot be mapped is left out of this run and reported, the others are synced.
    const unresolved = await mapUnknownSenators(senators);
    const skipped = new Set(unresolved.map((u) => u.matricule));

    // 2. Sync parliamentary groups and resolve real parties
    log.info("Syncing senate parliamentary groups...");
    const { groupsCreated, groupsUpdated, codeToGroupId, codeToPartyId } =
      await syncSenateParliamentaryGroups(senators);
    result.groupsCreated = groupsCreated;
    result.groupsUpdated = groupsUpdated;

    // 3. Sync senators (with real party ID, not group ID)
    log.info("Syncing senators...");
    for (const sen of senators) {
      if (skipped.has(sen.matricule)) continue;
      const status = await syncSenator(sen, codeToGroupId, codeToPartyId);
      if (status === "created") result.senatorsCreated++;
      else if (status === "updated") result.senatorsUpdated++;
      else if (status === "skipped")
        result.errors.push(
          `${sen.prenom} ${sen.nom} : mandat sénatorial fermé, non rouvert (senateurs.json pas encore à jour ?)`
        );
      else result.errors.push(`${sen.prenom} ${sen.nom}`);
    }

    // 3b. Who presides each group. After the senators, since it links them to the groups above.
    log.info("Syncing senate group presidencies...");
    const presidencies = await syncSenateGroupPresidencies(codeToGroupId);
    result.groupPresidenciesWritten = presidencies.written;
    result.errors.push(...presidencies.errors);

    if (unresolved.length > 0) {
      // An incomplete run closes nothing: before the switch of mandates, closing here would
      // end the outgoing senators on the sync date instead of 30 September.
      result.errors.push(new UnknownSenateMatriculesError(unresolved).message);
      log.error(new UnknownSenateMatriculesError(unresolved).message);
      return result;
    }

    // 4. Close mandates for senators no longer in the API
    const apiMatricules = new Set(senators.map((s) => s.matricule));

    const currentDbMandates = await db.mandate.findMany({
      where: { type: MandateType.SENATEUR, isCurrent: true, source: DataSource.SENAT },
      include: {
        politician: {
          select: {
            id: true,
            fullName: true,
            externalIds: {
              where: { source: DataSource.SENAT },
              select: { externalId: true },
            },
          },
        },
      },
    });

    let mandatesClosed = 0;
    for (const mandate of currentDbMandates) {
      const senatId = mandate.politician.externalIds[0]?.externalId;
      if (!senatId || !apiMatricules.has(senatId)) {
        await db.mandate.update({
          where: { id: mandate.id },
          data: { isCurrent: false, endDate: new Date() },
        });
        mandatesClosed++;
        log.info(`  Mandat fermé: ${mandate.politician.fullName}`);
      }
    }
    if (mandatesClosed > 0) {
      log.info(`${mandatesClosed} mandats sénatoriaux fermés (absents de l'API)`);
    }

    result.success = true;
    log.info("Sync completed", { result });
  } catch (error) {
    result.errors.push(String(error));
    log.error("Sync failed", { error });
  }

  return result;
}

/**
 * Get senator stats
 */
export async function getSenatStats() {
  const [senatorCount, currentSenatorMandates] = await Promise.all([
    db.politician.count({
      where: {
        mandates: {
          some: {
            type: MandateType.SENATEUR,
            isCurrent: true,
          },
        },
      },
    }),
    db.mandate.count({
      where: {
        type: MandateType.SENATEUR,
        isCurrent: true,
      },
    }),
  ]);

  return {
    senators: senatorCount,
    currentMandates: currentSenatorMandates,
  };
}
