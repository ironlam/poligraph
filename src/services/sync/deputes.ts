import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { db } from "@/lib/db";
import { confirmedNow } from "@/lib/mandates/confirmation";
import { generateSlug, generateUniqueSlug } from "@/lib/utils";
import { MandateType, DataSource, Chamber } from "@/generated/prisma";
import { DeputeCSV, SyncResult } from "./types";
import { politicianService } from "@/services/politician";
import { ASSEMBLY_GROUPS, type ParliamentaryGroupConfig } from "@/config/parliamentaryGroups";
import { HTTPClient } from "@/lib/api/http-client";
import { ASSEMBLEE_OPENDATA_RATE_LIMIT_MS } from "@/config/rate-limits";
import { extractZip } from "@/lib/parsing/unzip";
import { safeJsonParseOrThrow } from "@/lib/api/safe-json";
import {
  AN_ACTIVE_DEPUTIES_SOURCE_URL,
  MIN_ACTIVE_DEPUTIES,
  parseAnActiveDeputies,
  parseAnOrgan,
  type AnOrgan,
} from "@/lib/parlement/an-active-deputies";
import { upsertPoliticianExternalId } from "@/lib/prisma-helpers";
import { syncAnGroupPresidencies } from "./group-presidencies";
import { BIRTHDATE_TOLERANCE_MS } from "@/lib/identity/types";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("deputes");

/**
 * Fetch the sitting deputies from the Assemblée nationale's own open data (AMO10).
 *
 * The official source, rebuilt by the Assemblée every day: a third-party export can stop being
 * refreshed without saying so, and the sync would then keep writing stale groups.
 *
 * Throws when the archive holds too few deputies to be complete: the caller then writes nothing,
 * since an empty or truncated source would close the mandate of every deputy left out.
 */
export async function fetchActiveDeputies(): Promise<DeputeCSV[]> {
  log.info(`Fetching deputies from: ${AN_ACTIVE_DEPUTIES_SOURCE_URL}`);
  const tempDir = mkdtempSync(path.join(tmpdir(), "an-deputes-"));
  try {
    const client = new HTTPClient({ rateLimitMs: ASSEMBLEE_OPENDATA_RATE_LIMIT_MS });
    const { data: zip } = await client.getBuffer(AN_ACTIVE_DEPUTIES_SOURCE_URL);
    const zipPath = path.join(tempDir, "amo10.zip");
    writeFileSync(zipPath, zip);
    extractZip(zipPath, tempDir);

    const organs = new Map<string, AnOrgan>();
    for (const raw of readJsonDir(path.join(tempDir, "json", "organe"))) {
      const organ = parseAnOrgan(raw);
      if (organ) organs.set(organ.uid, organ);
    }
    const { deputies, invalid } = parseAnActiveDeputies(
      readJsonDir(path.join(tempDir, "json", "acteur")),
      organs
    );
    for (const reason of invalid) log.warn(`  ⚠ Député illisible : ${reason}`);

    if (invalid.length > 0 || deputies.length < MIN_ACTIVE_DEPUTIES) {
      throw new Error(
        `AMO10 incomplet : ${deputies.length} députés lus, ${invalid.length} illisibles ` +
          `(minimum ${MIN_ACTIVE_DEPUTIES}, aucun illisible). Rien n'est écrit.`
      );
    }

    log.info(`Parsed ${deputies.length} deputies from AMO10`);
    return deputies.map(normalizeDeputeRecord);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function readJsonDir(dir: string): unknown[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => safeJsonParseOrThrow<unknown>(readFileSync(path.join(dir, name), "utf8")));
}

/** Corsica must read "2A"/"2B", the INSEE upper case every reader matches. */
export function normalizeDeputeRecord(record: DeputeCSV): DeputeCSV {
  if (!record.departementCode) return record;
  return { ...record, departementCode: record.departementCode.toUpperCase() };
}

/**
 * Sync parliamentary groups from deputies data.
 *
 * Creates/updates ParliamentaryGroup records (not Party records).
 * Resolves the real party via the config's partyWikidataId.
 *
 * Returns maps for:
 * - csvToGroupId: CSV groupeAbrev → ParliamentaryGroup ID
 * - csvToPartyId: CSV groupeAbrev → real Party ID (or null if transpartisan)
 */
async function syncGroups(deputies: DeputeCSV[]): Promise<{
  groupsCreated: number;
  groupsUpdated: number;
  csvToGroupId: Map<string, string>;
  csvToPartyId: Map<string, string | null>;
}> {
  const uniqueGroups = new Map<string, string>();

  // Extract unique groups from CSV
  for (const dep of deputies) {
    if (dep.groupeAbrev && !uniqueGroups.has(dep.groupeAbrev)) {
      uniqueGroups.set(dep.groupeAbrev, dep.groupe);
    }
  }

  let groupsCreated = 0;
  let groupsUpdated = 0;
  const csvToGroupId = new Map<string, string>();
  const csvToPartyId = new Map<string, string | null>();

  // Extract legislature from first deputy (all share the same)
  const csvLegislature = deputies[0]?.legislature ? parseInt(deputies[0].legislature, 10) : null;

  for (const [csvAbrev, fullName] of uniqueGroups) {
    const config: ParliamentaryGroupConfig | undefined = ASSEMBLY_GROUPS[csvAbrev];
    const groupCode = config?.code || csvAbrev;
    const groupName = config?.name || fullName;

    // 1. Upsert parliamentary group
    const leg = csvLegislature ?? 17;
    const slug = `${groupCode.toLowerCase()}-an-${leg}`;
    const groupData = {
      name: groupName,
      shortName: config?.shortName || null,
      color: config?.color || "#888888",
      chamber: Chamber.AN,
      politicalPosition: config?.politicalPosition || null,
      wikidataId: config?.wikidataId || null,
      slug,
      ...(csvLegislature ? { legislature: csvLegislature } : {}),
    };

    let group = await db.parliamentaryGroup.findUnique({
      where: { code_chamber: { code: groupCode, chamber: Chamber.AN } },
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

    csvToGroupId.set(csvAbrev, group.id);

    // 2. Resolve real party via defaultPartyId (set during seed)
    //    or look up by Wikidata ID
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

      // Update the group's defaultPartyId for future use
      if (realPartyId) {
        await db.parliamentaryGroup.update({
          where: { id: group.id },
          data: { defaultPartyId: realPartyId },
        });
      }
    }

    csvToPartyId.set(csvAbrev, realPartyId);
  }

  return { groupsCreated, groupsUpdated, csvToGroupId, csvToPartyId };
}

/**
 * Sync a single deputy
 */
async function syncDeputy(
  dep: DeputeCSV,
  groupMap: Map<string, string>,
  partyMap: Map<string, string | null>
): Promise<"created" | "updated" | "error"> {
  try {
    const slug = generateSlug(`${dep.prenom}-${dep.nom}`);
    const fullName = `${dep.prenom} ${dep.nom}`;
    const partyId = partyMap.get(dep.groupeAbrev) ?? null;
    const groupId = groupMap.get(dep.groupeAbrev) || null;

    const birthDate = dep.naissance ? new Date(dep.naissance) : null;
    const mandateStart = dep.datePriseFonction ? new Date(dep.datePriseFonction) : new Date();

    const existing = await findExistingDeputy(dep, birthDate);

    // Photo URL from Assemblée nationale (official, higher quality)
    const anNumericId = dep.id.replace("PA", "");
    const photoUrl = `https://www.assemblee-nationale.fr/dyn/static/tribun/17/photos/carre/${anNumericId}.jpg`;

    const contactData = {
      contactEmail: dep.mail || null,
      contactTwitter: dep.twitter || null,
      contactFacebook: dep.facebook || null,
      contactWebsite: dep.website || null,
    };

    // No slug here: an existing profile keeps its URL, and a new one gets a free slug below.
    const politicianData = {
      civility: dep.civ || null,
      firstName: dep.prenom,
      lastName: dep.nom,
      fullName,
      birthDate,
      birthPlace: dep.villeNaissance || null,
      photoUrl,
      photoSource: "assemblee-nationale",
      officialId: dep.id,
    };

    const mandateData = {
      type: MandateType.DEPUTE,
      title: `Député${dep.civ === "Mme" ? "e" : ""} de la ${dep.circo}${getOrdinalSuffix(dep.circo)} circonscription`,
      institution: "Assemblée nationale",
      constituency: `${dep.departementNom} (${dep.circo})`,
      departmentCode: dep.departementCode || null,
      startDate: mandateStart,
      isCurrent: true,
      lastConfirmedAt: confirmedNow(),
      source: DataSource.ASSEMBLEE_NATIONALE,
      sourceUrl: `https://www.assemblee-nationale.fr/dyn/deputes/${dep.id}`,
      officialUrl: `https://www.assemblee-nationale.fr/dyn/deputes/${dep.id}`,
      externalId: `${dep.id}-leg${dep.legislature}`,
    };

    if (existing) {
      // Update politician
      await db.politician.update({
        where: { id: existing.id },
        data: {
          ...politicianData,
          ...(existing.contactOverride ? {} : contactData),
        },
      });

      // Update party affiliation via service (real party, not group)
      await politicianService.setCurrentParty(existing.id, partyId);

      // Upsert external IDs
      await upsertExternalIds(existing.id, dep.id);

      // Update or create current mandate
      const existingMandate = existing.mandates.find(
        (m) => m.externalId === mandateData.externalId
      );

      if (existingMandate) {
        await db.mandate.update({
          where: { id: existingMandate.id },
          data: {
            ...mandateData,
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
        // Mark old mandates as not current
        await db.mandate.updateMany({
          where: { politicianId: existing.id, isCurrent: true },
          data: { isCurrent: false },
        });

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
      // Create new politician with mandate
      const newPolitician = await db.politician.create({
        data: {
          ...politicianData,
          slug: await generateUniqueSlug(slug, slugTaken),
          ...contactData,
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

      // Create external IDs
      await upsertExternalIds(newPolitician.id, dep.id);

      return "created";
    }
  } catch (error) {
    log.error(`Error syncing deputy ${dep.prenom} ${dep.nom}`, { error });
    return "error";
  }
}

async function slugTaken(slug: string): Promise<boolean> {
  return (await db.politician.count({ where: { slug } })) > 0;
}

/**
 * The base row of a deputy: by AN identifier first, then by identity.
 *
 * Never by slug: a slug names a person by name only, and the base holds homonyms (mayors,
 * candidates). Matching on it would write a deputy's identity onto someone else's profile.
 *
 * The identity step exists for a person another source created first (a substitute that Wikidata
 * knew before the Assemblée published them): without it the sync would create a second row. It
 * only takes a row with no AN identifier, the same first name and birth date, and the same last
 * name or one that the other extends with a hyphen ("Duizidou" and "Duizidou-Agest"), and only
 * when exactly one row qualifies.
 */
export async function findExistingDeputy(dep: DeputeCSV, birthDate: Date | null) {
  const keys = [
    { officialId: dep.id },
    { externalIds: { some: { source: DataSource.ASSEMBLEE_NATIONALE, externalId: dep.id } } },
  ];
  for (const where of keys) {
    const found = await db.politician.findFirst({ where, include: { mandates: true } });
    if (found) return found;
  }
  if (!birthDate) return null;

  const candidates = await db.politician.findMany({
    where: {
      officialId: null,
      firstName: { equals: dep.prenom, mode: "insensitive" },
      birthDate: {
        gte: new Date(birthDate.getTime() - BIRTHDATE_TOLERANCE_MS),
        lte: new Date(birthDate.getTime() + BIRTHDATE_TOLERANCE_MS),
      },
      externalIds: { none: { source: DataSource.ASSEMBLEE_NATIONALE } },
    },
    include: { mandates: true },
  });
  const matches = candidates.filter((candidate) => isSameLastName(candidate.lastName, dep.nom));
  if (matches.length !== 1) return null;
  log.info(`  ≈ Matched by identity: ${matches[0]!.fullName} → ${dep.prenom} ${dep.nom}`);
  return matches[0]!;
}

function foldName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

/** Same last name, or one extended by a hyphenated part ("Duizidou" and "Duizidou-Agest"). */
export function isSameLastName(a: string, b: string): boolean {
  const x = foldName(a);
  const y = foldName(b);
  if (!x || !y) return false;
  return x === y || x.startsWith(`${y}-`) || y.startsWith(`${x}-`);
}

/**
 * Get ordinal suffix for French numbers
 */
function getOrdinalSuffix(n: string): string {
  const num = parseInt(n, 10);
  if (num === 1) return "ère";
  return "ème";
}

/**
 * Upsert external IDs for a politician
 */
async function upsertExternalIds(politicianId: string, anId: string): Promise<void> {
  // Assemblée Nationale ID
  await upsertPoliticianExternalId(
    politicianId,
    DataSource.ASSEMBLEE_NATIONALE,
    anId,
    `https://www.assemblee-nationale.fr/dyn/deputes/${anId}`
  );
}

/**
 * Deactivate mandates for deputies no longer in the CSV.
 *
 * Two-pass approach:
 * 1. AN-sourced mandates: compare AN external IDs against the CSV
 * 2. Non-AN-sourced mandates (Wikidata, etc.): if no AN-sourced mandate
 *    exists for the same politician, and politician isn't in the CSV, close it.
 */
async function deactivateStaleMandates(activeAnIds: Set<string>): Promise<number> {
  let count = 0;
  const today = new Date();

  // Pass 1: AN-sourced mandates
  const anMandates = await db.mandate.findMany({
    where: {
      type: MandateType.DEPUTE,
      isCurrent: true,
      source: DataSource.ASSEMBLEE_NATIONALE,
    },
    include: {
      politician: {
        select: {
          id: true,
          fullName: true,
          externalIds: {
            where: { source: DataSource.ASSEMBLEE_NATIONALE },
            select: { externalId: true },
          },
        },
      },
    },
  });

  for (const mandate of anMandates) {
    const anId = mandate.politician.externalIds[0]?.externalId;
    if (!anId || !activeAnIds.has(anId)) {
      await db.mandate.update({
        where: { id: mandate.id },
        data: { isCurrent: false, endDate: today },
      });
      log.info(`  ⊘ Deactivated (AN): ${mandate.politician.fullName} (${anId || "no AN ID"})`);
      count++;
    }
  }

  // Pass 2: non-AN-sourced DEPUTE mandates (Wikidata, HATVP, etc.)
  const nonAnMandates = await db.mandate.findMany({
    where: {
      type: MandateType.DEPUTE,
      isCurrent: true,
      source: { not: DataSource.ASSEMBLEE_NATIONALE },
    },
    include: {
      politician: {
        select: {
          id: true,
          fullName: true,
          officialId: true,
          externalIds: {
            where: { source: DataSource.ASSEMBLEE_NATIONALE },
            select: { externalId: true },
          },
        },
      },
    },
  });

  for (const mandate of nonAnMandates) {
    // Skip if politician also has a current AN-sourced mandate (handled in pass 1)
    const hasAnMandate = anMandates.some((m) => m.politician.id === mandate.politician.id);
    if (hasAnMandate) continue;

    // Check if politician matches anyone in the CSV
    const anId = mandate.politician.externalIds[0]?.externalId || mandate.politician.officialId;
    if (!anId || !activeAnIds.has(anId)) {
      await db.mandate.update({
        where: { id: mandate.id },
        data: { isCurrent: false, endDate: today },
      });
      log.info(`  ⊘ Deactivated (${mandate.source || "unknown"}): ${mandate.politician.fullName}`);
      count++;
    }
  }

  return count;
}

/**
 * Main sync function - imports/updates all deputies
 */
export async function syncDeputes(): Promise<SyncResult> {
  const result: SyncResult = {
    success: false,
    groupsCreated: 0,
    groupsUpdated: 0,
    deputiesCreated: 0,
    deputiesUpdated: 0,
    deputiesDeactivated: 0,
    groupPresidenciesWritten: 0,
    errors: [],
  };

  try {
    log.info("Starting deputies sync...");

    // 1. Fetch data
    const deputies = await fetchActiveDeputies();

    // 2. Sync parliamentary groups and resolve real parties
    log.info("Syncing parliamentary groups...");
    const { groupsCreated, groupsUpdated, csvToGroupId, csvToPartyId } = await syncGroups(deputies);
    result.groupsCreated = groupsCreated;
    result.groupsUpdated = groupsUpdated;

    // 3. Sync deputies (with real party ID, not group ID)
    log.info("Syncing deputies...");
    for (const dep of deputies) {
      const status = await syncDeputy(dep, csvToGroupId, csvToPartyId);
      if (status === "created") result.deputiesCreated++;
      else if (status === "updated") result.deputiesUpdated++;
      else result.errors.push(`${dep.prenom} ${dep.nom}`);
    }

    // 4. Deactivate mandates for deputies no longer in CSV
    log.info("Checking for stale mandates...");
    const activeAnIds = new Set(deputies.map((d) => d.id));
    result.deputiesDeactivated = await deactivateStaleMandates(activeAnIds);

    // 5. Who presides each group. Last, since it links deputies and groups written above.
    log.info("Syncing group presidencies...");
    const presidencies = await syncAnGroupPresidencies();
    result.groupPresidenciesWritten = presidencies.written;
    result.errors.push(...presidencies.errors);

    result.success = true;
    log.info("Sync completed", { result });
  } catch (error) {
    result.errors.push(String(error));
    log.error("Sync failed", { error });
  }

  return result;
}

/**
 * Get sync status/stats
 */
export async function getSyncStats() {
  const [politicianCount, partyCount, mandateCount] = await Promise.all([
    db.politician.count(),
    db.party.count(),
    db.mandate.count({ where: { isCurrent: true } }),
  ]);

  return {
    politicians: politicianCount,
    parties: partyCount,
    currentMandates: mandateCount,
  };
}
