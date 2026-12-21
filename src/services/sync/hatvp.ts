import {
  MAX_WITHDRAWN_RATE,
  declarationKey,
  diffPublication,
  publishedFileNames,
  withdrawnRate,
  type PublicationEvidence,
} from "./hatvp-unpublished";
import { db } from "@/lib/db";
import { DataSource, DeclarationType, Prisma } from "@/generated/prisma";
import { parse } from "csv-parse/sync";
import { HATVPCSV, HATVPSyncResult, HATVP_DOCUMENT_TYPE_MAPPING } from "./types";
import { HTTPClient } from "@/lib/api/http-client";
import { HATVP_RATE_LIMIT_MS } from "@/config/rate-limits";
import { parseHATVPXml } from "./hatvp-xml";
import { DeclarationDetails } from "@/types/hatvp";
import { upsertPoliticianExternalId } from "@/lib/prisma-helpers";
import { shouldUpdatePhoto } from "@/config/photos";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";
import {
  MAX_UNMATCHED_NATIONAL_RATE,
  declarationDocumentUrl,
  groupHatvpPersons,
  hatvpNameKey,
  isNationalDeclarant,
  contradictsBirthDate,
  isIdentifierProof,
  type MatchedDeclarant,
  needsBirthDate,
  partitionMixedPages,
  parseHatvpBirthDate,
  resolveHatvpIdentity,
  summarizeUnmatched,
  unmatchedNationalRate,
  type HatvpIdentityIndex,
  type HatvpPerson,
  type HatvpUnmatched,
  type KnownPolitician,
} from "./hatvp-identity";
import {
  diffPendingDeclarations,
  planPendingDeclarations,
  type PlannedPending,
} from "./hatvp-pending";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("hatvp");

const client = new HTTPClient({ rateLimitMs: HATVP_RATE_LIMIT_MS });

const DIA_TYPES = new Set(["di", "dim", "dia", "diam"]);

const HATVP_CSV_URL = "https://www.hatvp.fr/livraison/opendata/liste.csv";

/**
 * Fetch and parse HATVP declarations CSV
 */
async function fetchHATVPCSV(): Promise<HATVPCSV[]> {
  log.info(`Fetching HATVP data from: ${HATVP_CSV_URL}`);

  const { data: csvText } = await client.getText(HATVP_CSV_URL);
  const records = parse(csvText, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    delimiter: ";",
    bom: true,
  }) as HATVPCSV[];

  log.info(`Parsed ${records.length} declaration records`);
  return records;
}

/**
 * Map HATVP document type to DeclarationType
 */
function getDeclarationType(typeDoc: string): DeclarationType {
  const mapping = HATVP_DOCUMENT_TYPE_MAPPING[typeDoc];
  switch (mapping) {
    case "INTERETS":
      return DeclarationType.INTERETS;
    case "PATRIMOINE_DEBUT_MANDAT":
      return DeclarationType.PATRIMOINE_DEBUT_MANDAT;
    case "PATRIMOINE_FIN_MANDAT":
      return DeclarationType.PATRIMOINE_FIN_MANDAT;
    case "PATRIMOINE_MODIFICATION":
      return DeclarationType.PATRIMOINE_MODIFICATION;
    default:
      return DeclarationType.INTERETS;
  }
}

/**
 * Extract year from declaration
 */
function extractYear(datePublication: string, dateDepot: string): number {
  const dateStr = datePublication || dateDepot;
  if (dateStr && dateStr.length >= 4) {
    const year = parseInt(dateStr.substring(0, 4), 10);
    if (!isNaN(year)) return year;
  }
  return new Date().getFullYear();
}

/** Published XML files, fetched once per run: the identity check and the details read the same. */
const xmlCache = new Map<string, Promise<string | null>>();

function fetchXml(openDataFilename: string): Promise<string | null> {
  let pending = xmlCache.get(openDataFilename);
  if (!pending) {
    pending = client
      .getText(`https://www.hatvp.fr/livraison/dossiers/${openDataFilename}`)
      .then(({ data }) => data)
      .catch((error) => {
        log.error(`Failed to fetch XML ${openDataFilename}:`, error);
        return null;
      });
    xmlCache.set(openDataFilename, pending);
  }
  return pending;
}

async function fetchAndParseXml(openDataFilename: string): Promise<DeclarationDetails | null> {
  const xml = await fetchXml(openDataFilename);
  if (xml === null) return null;
  try {
    return parseHATVPXml(xml);
  } catch (error) {
    log.error(`Failed to parse XML ${openDataFilename}`, { error });
    return null;
  }
}

/** The declarant's birth date, from the first published file that states one. */
async function fetchBirthDate(person: HatvpPerson): Promise<Date | null> {
  // An asset declaration that is not online has no file to read (see declarationDocumentUrl).
  const files = person.published
    .filter((row) => row.open_data && declarationDocumentUrl(row) !== null)
    .map((row) => row.open_data);
  for (const file of new Set(files)) {
    const xml = await fetchXml(file);
    const birthDate = xml ? parseHatvpBirthDate(xml) : null;
    if (birthDate) return birthDate;
  }
  return null;
}

/**
 * Everything the identity rules read, in three queries. Mandates come from a flat query: a nested
 * select makes Prisma send one bind parameter per politician, past PostgreSQL's limit.
 */
async function loadIdentityIndex(persons: HatvpPerson[]): Promise<HatvpIdentityIndex> {
  const wantedNames = new Set(persons.map((person) => hatvpNameKey(person.prenom, person.nom)));

  const [externalIds, politicians] = await Promise.all([
    db.externalId.findMany({
      where: {
        source: { in: [DataSource.HATVP, DataSource.ASSEMBLEE_NATIONALE, DataSource.SENAT] },
        politicianId: { not: null },
      },
      select: { source: true, externalId: true, politicianId: true },
    }),
    db.politician.findMany({
      select: { id: true, firstName: true, lastName: true, birthDate: true },
    }),
  ]);

  const byHatvpId = new Map<string, string>();
  const byParliamentId = new Map<string, string>();
  for (const row of externalIds) {
    if (!row.politicianId) continue;
    if (row.source === DataSource.HATVP) byHatvpId.set(row.externalId, row.politicianId);
    else if (row.source === DataSource.ASSEMBLEE_NATIONALE) {
      byParliamentId.set(`AN:${row.externalId}`, row.politicianId);
    } else byParliamentId.set(`SENAT:${row.externalId}`, row.politicianId);
  }

  const identified = new Set([...byHatvpId.values(), ...byParliamentId.values()]);
  const birthDateById = new Map<string, Date>();
  const byName = new Map<string, KnownPolitician[]>();
  const namesakes = new Map<string, KnownPolitician>();
  for (const politician of politicians) {
    if (politician.birthDate && identified.has(politician.id)) {
      birthDateById.set(politician.id, politician.birthDate);
    }
    const key = hatvpNameKey(politician.firstName, politician.lastName);
    if (!wantedNames.has(key)) continue;
    const known: KnownPolitician = {
      id: politician.id,
      birthDate: politician.birthDate,
      mandates: [],
    };
    namesakes.set(politician.id, known);
    const list = byName.get(key);
    if (list) list.push(known);
    else byName.set(key, [known]);
  }

  const ids = [...namesakes.keys()];
  const CHUNK = 5000;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const mandates = await db.mandate.findMany({
      where: { politicianId: { in: ids.slice(i, i + CHUNK) } },
      select: { politicianId: true, type: true, departmentCode: true },
    });
    for (const mandate of mandates) {
      namesakes
        .get(mandate.politicianId)
        ?.mandates.push({ type: mandate.type, departmentCode: mandate.departmentCode });
    }
  }

  return { byHatvpId, byParliamentId, byName, birthDateById };
}

type PlannedDeclaration = { row: HATVPCSV; type: DeclarationType; year: number };

/**
 * One declaration per type and year, the model's key. When the HATVP published several the same
 * year (a declaration and its amendments), the latest one stands.
 */
export function planDeclarations(published: HATVPCSV[]): PlannedDeclaration[] {
  const stamp = (row: HATVPCSV) => `${row.date_publication}|${row.date_depot}`;
  const latest = new Map<string, PlannedDeclaration>();
  for (const row of [...published].sort((a, b) => stamp(a).localeCompare(stamp(b)))) {
    // The list also carries documents that are not declarations (an "appreciation" of the HATVP).
    if (!(row.type_document in HATVP_DOCUMENT_TYPE_MAPPING)) continue;
    const type = getDeclarationType(row.type_document);
    const year = extractYear(row.date_publication, row.date_depot);
    latest.set(`${type}:${year}`, { row, type, year });
  }
  return [...latest.values()];
}

/**
 * Sync a single declaration
 */
async function syncDeclaration(
  planned: PlannedDeclaration,
  politicianId: string
): Promise<{
  status: "created" | "updated" | "unchanged" | "error";
  xml: "parsed" | "failed" | null;
}> {
  const { row, type, year } = planned;
  try {
    const existing = await db.declaration.findUnique({
      where: { politicianId_type_year: { politicianId, type, year } },
      select: { id: true, details: true, hatvpUrl: true, pdfUrl: true },
    });

    // Details are parsed once: an interests declaration already detailed is not fetched again.
    let details: DeclarationDetails | null = null;
    let xml: "parsed" | "failed" | null = null;
    if (row.open_data && DIA_TYPES.has(row.type_document) && existing?.details == null) {
      details = await fetchAndParseXml(row.open_data);
      xml = details ? "parsed" : "failed";
    }

    const hatvpUrl = row.url_dossier
      ? `https://www.hatvp.fr${row.url_dossier}`
      : `https://www.hatvp.fr/consulter-les-declarations/`;
    const pdfUrl = declarationDocumentUrl(row);
    const data = {
      type,
      year,
      hatvpUrl,
      pdfUrl,
      details: (details as unknown as Prisma.InputJsonValue) ?? undefined,
    };

    if (!existing) {
      await db.declaration.create({ data: { ...data, politicianId } });
      return { status: "created", xml };
    }
    // `updatedAt` dates the pages built on declarations (sitemap included): a run that changes
    // nothing must not move it.
    if (details === null && existing.hatvpUrl === hatvpUrl && existing.pdfUrl === pdfUrl) {
      return { status: "unchanged", xml };
    }
    await db.declaration.update({ where: { id: existing.id }, data });
    return { status: "updated", xml };
  } catch (error) {
    log.error(`Error syncing declaration for politician ${politicianId}`, { error });
    return { status: "error", xml: null };
  }
}

/**
 * Update politician photo from HATVP if available and not already set. Returns whether the row
 * changed: a run that finds the same photo writes nothing, so it moves no `updatedAt` and asks
 * for no recompute.
 */
async function updatePhotoFromHATVP(
  politicianId: string,
  photoUrl: string | null
): Promise<boolean> {
  if (!photoUrl || photoUrl.trim() === "") return false;

  const politician = await db.politician.findUnique({
    where: { id: politicianId },
    select: { photoUrl: true, photoSource: true },
  });
  if (politician?.photoUrl === photoUrl && politician.photoSource === "hatvp") return false;

  // Only update if the new source has equal or higher priority than the current one
  if (!shouldUpdatePhoto(politician?.photoSource, "hatvp")) return false;
  await db.politician.update({
    where: { id: politicianId },
    data: {
      photoUrl,
      photoSource: "hatvp",
    },
  });
  return true;
}

/** Writes one declarant. Returns whether anything the profile shows was created or changed. */
async function writePerson(
  person: HatvpPerson,
  politicianId: string,
  result: HATVPSyncResult
): Promise<boolean> {
  const first = person.published[0]!;
  let changed = await updatePhotoFromHATVP(
    politicianId,
    person.rows.find((row) => row.url_photo)?.url_photo ?? null
  );

  // `classement` is the canonical HATVP person id (Wikidata P4703).
  if (person.classement) {
    const hatvpUrl = first.url_dossier
      ? `https://www.hatvp.fr${first.url_dossier}`
      : `https://www.hatvp.fr/fiche-nominative/?declarant=${person.classement}`;
    if (
      await upsertPoliticianExternalId(politicianId, DataSource.HATVP, person.classement, hatvpUrl)
    ) {
      changed = true;
    }
  }

  for (const planned of planDeclarations(person.published)) {
    const { status, xml } = await syncDeclaration(planned, politicianId);
    if (xml === "parsed") result.xmlParsed++;
    else if (xml === "failed") result.xmlErrors++;
    if (status === "created") result.declarationsCreated++;
    else if (status === "updated") result.declarationsUpdated++;
    else if (status === "error")
      result.errors.push(`Declaration for ${person.prenom} ${person.nom}`);
    if (status === "created" || status === "updated") changed = true;
  }
  return changed;
}

/**
 * Dates the stored declarations the HATVP no longer lists, and lifts the date of those it lists
 * again. Nothing is deleted. In a dry run, only counts.
 */
async function datePublication(
  evidence: PublicationEvidence,
  result: HATVPSyncResult
): Promise<boolean> {
  const stored = await db.declaration.findMany({
    select: {
      id: true,
      politicianId: true,
      type: true,
      year: true,
      hatvpUrl: true,
      pdfUrl: true,
      unpublishedAt: true,
    },
  });
  const { withdrawn, restored, heldAsPublished } = diffPublication(stored, evidence);
  const rate = withdrawnRate(withdrawn.length, heldAsPublished);
  if (rate > MAX_WITHDRAWN_RATE) {
    result.errors.push(
      `${(rate * 100).toFixed(1)} % des déclarations tenues pour publiées manquent dans la liste (seuil ${MAX_WITHDRAWN_RATE * 100} %) : liste vide, tronquée ou changée. Aucune déclaration n'est datée.`
    );
    return false;
  }
  result.declarationsUnpublished = withdrawn.length;
  result.declarationsRepublished = restored.length;
  log.info(
    `\nDéclarations que la HATVP ne publie plus : ${withdrawn.length} à dater (conservées), ${restored.length} de nouveau publiées.`
  );
  if (result.dryRun || withdrawn.length + restored.length === 0) return true;

  const CHUNK = 1000;
  const now = new Date();
  for (let i = 0; i < withdrawn.length; i += CHUNK) {
    await db.declaration.updateMany({
      where: { id: { in: withdrawn.slice(i, i + CHUNK) } },
      data: { unpublishedAt: now },
    });
  }
  for (let i = 0; i < restored.length; i += CHUNK) {
    await db.declaration.updateMany({
      where: { id: { in: restored.slice(i, i + CHUNK) } },
      data: { unpublishedAt: null },
    });
  }
  const changed = new Set([...withdrawn, ...restored]);
  const politicianIds = [
    ...new Set(stored.filter((row) => changed.has(row.id)).map((row) => row.politicianId)),
  ];
  await requestProfileRefresh({ politicianIds }, "sync:hatvp");
  return true;
}

type BirthDateConflict = { name: string; politicianId: string; published: Date; known: Date };

const frenchDay = (date: Date) =>
  date.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short" });

function printConflicts(conflicts: BirthDateConflict[], skipped: string[]): void {
  if (conflicts.length === 0) return;
  log.info(`\nDates de naissance contradictoires (${conflicts.length}) : fiches à vérifier.`);
  for (const conflict of conflicts) {
    log.info(
      `  - ${conflict.name} : né(e) le ${frenchDay(conflict.published)} selon la HATVP, le ${frenchDay(conflict.known)} sur la fiche ${conflict.politicianId}`
    );
  }
  for (const name of skipped) log.info(`  - ${name} : rattaché à l'une de ces fiches, non écrit`);
}

function printReport(result: HATVPSyncResult, unmatched: HatvpUnmatched[]): void {
  log.info("\nDéclarants non rapprochés, par type de mandat et par motif :");
  // A table for the person running the import: it has no one-line form worth logging.
  // eslint-disable-next-line no-console
  console.table(result.unmatchedByTypeMandat);
  const national = unmatched.filter((entry) => entry.national);
  if (national.length > 0) {
    log.info("\nDéclarants nationaux non rapprochés :");
    for (const entry of national) {
      log.info(`  - ${entry.name} (${entry.typesMandat.join(", ")}) : ${entry.refusal}`);
    }
  }
  const namesakes = unmatched.filter((entry) => !entry.national && entry.refusal !== "NO_NAMESAKE");
  if (namesakes.length > 0) {
    log.info(`\nHomonymes écartés ou non confirmés (${namesakes.length}), 40 premiers :`);
    for (const entry of namesakes.slice(0, 40)) {
      log.info(`  - ${entry.name} (${entry.typesMandat.join(", ")}) : ${entry.refusal}`);
    }
  }
}

/**
 * Rewrites the set of declarations filed and awaiting publication. Only called on a list that
 * passed the national threshold: a truncated list would otherwise erase what it fails to name.
 */
async function writePendingDeclarations(
  wanted: PlannedPending[],
  result: HATVPSyncResult
): Promise<void> {
  const stored = await db.hatvpPendingDeclaration.findMany({
    select: { id: true, politicianId: true, type: true, depositedAt: true, hatvpUrl: true },
  });
  const { create, remove, relink } = diffPendingDeclarations(stored, wanted);
  result.pendingDeclarationsChanged = create.length + remove.length + relink.length;
  log.info(
    `\nDéclarations déposées, publication à venir : ${wanted.length} (${create.length} nouvelles, ${remove.length} retirées).`
  );
  if (result.dryRun || result.pendingDeclarationsChanged === 0) return;

  await db.$transaction([
    db.hatvpPendingDeclaration.deleteMany({ where: { id: { in: remove } } }),
    db.hatvpPendingDeclaration.createMany({ data: create, skipDuplicates: true }),
    ...relink.map(({ id, hatvpUrl }) =>
      db.hatvpPendingDeclaration.update({ where: { id }, data: { hatvpUrl } })
    ),
  ]);
}

/**
 * Imports the declarations the HATVP has published, for the declarants this site can identify.
 * With `dryRun`, reads and reports without writing anything.
 */
export async function syncHATVP(options: { dryRun?: boolean } = {}): Promise<HATVPSyncResult> {
  const dryRun = options.dryRun ?? false;
  const result: HATVPSyncResult = {
    success: false,
    dryRun,
    declarationsCreated: 0,
    declarationsUpdated: 0,
    declarationsPlanned: 0,
    politiciansMatched: 0,
    politiciansNotFound: 0,
    declarantsNotPublished: 0,
    matchedByProof: {},
    birthDateConflicts: 0,
    declarationsUnpublished: 0,
    declarationsRepublished: 0,
    pendingDeclarationsPlanned: 0,
    pendingDeclarationsChanged: 0,
    unmatchedByTypeMandat: {},
    unmatchedNationalRate: 0,
    xmlParsed: 0,
    xmlErrors: 0,
    errors: [],
  };

  try {
    log.info(`Starting HATVP sync${dryRun ? " (dry run, no write)" : ""}...`);
    xmlCache.clear();

    const persons = groupHatvpPersons(await fetchHATVPCSV());
    const declarants = persons.filter((person) => person.published.length > 0);
    result.declarantsNotPublished = persons.length - declarants.length;
    log.info(
      `${declarants.length} declarants with a published declaration, ${result.declarantsNotPublished} without`
    );

    // Declarants with nothing published but a filing awaiting publication: resolved apart, on an
    // identifier or a mandate only (no published file gives a birth date), and kept out of the
    // counters and thresholds below, which describe published declarations.
    const pendingOnly = persons.filter(
      (person) => person.published.length === 0 && person.pending.length > 0
    );

    const index = await loadIdentityIndex([...declarants, ...pendingOnly]);
    const unmatched: HatvpUnmatched[] = [];
    const matched: Array<MatchedDeclarant & { person: HatvpPerson }> = [];
    const conflicts: BirthDateConflict[] = [];
    // Two namesakes can reach the same page: the declarant is the key, not the name.
    const conflicting = new Set<HatvpPerson>();
    // Declarants whose profile data changed in this run, not every declarant matched: a weekly run
    // that finds nothing new must ask for no recompute (AGENTS.md, "Downstream work follows real
    // changes").
    const changedIds: string[] = [];
    let nationalMatched = 0;
    let nationalUnmatched = 0;

    // Every declarant is resolved before anything is written: a page found to mix two people
    // must receive nothing, whichever of its declarants the list names first.
    for (const person of declarants) {
      const birthDate = needsBirthDate(person, index) ? await fetchBirthDate(person) : null;
      const verdict = resolveHatvpIdentity(person, index, birthDate);
      const national = isNationalDeclarant(person);

      if (verdict.politicianId === null) {
        result.politiciansNotFound++;
        if (national) nationalUnmatched++;
        unmatched.push({
          name: `${person.prenom} ${person.nom}`,
          typesMandat: [...new Set(person.rows.map((row) => row.type_mandat))],
          refusal: verdict.refusal,
          publishedDeclarations: person.published.length,
          national,
        });
        continue;
      }

      result.politiciansMatched++;
      if (national) nationalMatched++;
      result.matchedByProof[verdict.proof] = (result.matchedByProof[verdict.proof] ?? 0) + 1;
      const known = index.birthDateById.get(verdict.politicianId) ?? null;
      let publishedBirthDate = birthDate;
      if (known && isIdentifierProof(verdict.proof)) {
        publishedBirthDate = await fetchBirthDate(person);
        if (contradictsBirthDate(known, publishedBirthDate)) {
          conflicting.add(person);
          conflicts.push({
            name: `${person.prenom} ${person.nom}`,
            politicianId: verdict.politicianId,
            published: publishedBirthDate!,
            known,
          });
        }
      }
      matched.push({
        person,
        politicianId: verdict.politicianId,
        proof: verdict.proof,
        publishedBirthDate,
      });
    }

    const mixedPages = new Set(conflicts.map((conflict) => conflict.politicianId));
    const { writable, held } = partitionMixedPages(matched, mixedPages);
    const skipped = held
      .filter(({ person }) => !conflicting.has(person))
      .map(({ person }) => `${person.prenom} ${person.nom}`);
    result.birthDateConflicts = conflicts.length;

    const planned = new Set<string>();
    for (const { person, politicianId } of writable) {
      const plan = planDeclarations(person.published);
      for (const { type, year } of plan) planned.add(declarationKey(politicianId, type, year));
      result.declarationsPlanned += plan.length;
      if (!dryRun && (await writePerson(person, politicianId, result))) {
        changedIds.push(politicianId);
      }
    }

    const pendingMatched: Array<MatchedDeclarant & { person: HatvpPerson }> = [];
    for (const person of pendingOnly) {
      const verdict = resolveHatvpIdentity(person, index, null);
      if (verdict.politicianId === null) continue;
      pendingMatched.push({
        person,
        politicianId: verdict.politicianId,
        proof: verdict.proof,
        publishedBirthDate: null,
      });
    }
    // Partitioned with the published matches: their birth dates are what tells two people
    // sharing one page apart, and a pending filing has none of its own.
    const pendingWanted = partitionMixedPages(
      [...matched, ...pendingMatched],
      mixedPages
    ).writable.flatMap(({ person, politicianId }) =>
      planPendingDeclarations(politicianId, person.pending)
    );
    result.pendingDeclarationsPlanned = pendingWanted.length;

    result.unmatchedByTypeMandat = summarizeUnmatched(unmatched);
    result.unmatchedNationalRate = unmatchedNationalRate(nationalMatched, nationalUnmatched);
    printReport(result, unmatched);
    printConflicts(conflicts, skipped);

    // The profile page reads a precomputed document: without this, a new declaration stays
    // invisible there until the next reconcile.
    if (changedIds.length > 0) {
      await requestProfileRefresh({ politicianIds: changedIds }, "sync:hatvp");
    }

    let publicationJudged = true;
    // Read after the writes, and only on a list that passed the threshold: a truncated or
    // reshaped list would otherwise date as withdrawn everything it fails to name.
    if (result.unmatchedNationalRate <= MAX_UNMATCHED_NATIONAL_RATE) {
      const judged = new Set([
        ...index.byHatvpId.values(),
        ...writable.map((entry) => entry.politicianId),
      ]);
      publicationJudged = await datePublication(
        {
          planned,
          publishedFiles: publishedFileNames(declarants.flatMap((person) => person.published)),
          judged,
        },
        result
      );
      // Same verdict on the list: one that cannot date withdrawals cannot erase filings either.
      if (publicationJudged) await writePendingDeclarations(pendingWanted, result);
    }

    if (result.unmatchedNationalRate > MAX_UNMATCHED_NATIONAL_RATE) {
      result.errors.push(
        `${(result.unmatchedNationalRate * 100).toFixed(1)} % des déclarants nationaux ne sont pas rapprochés (seuil ${MAX_UNMATCHED_NATIONAL_RATE * 100} %) : un identifiant ou un format a changé.`
      );
    } else {
      // A list too short to date withdrawals from is a failed run too.
      result.success = publicationJudged;
    }
    log.info("\nSync completed:", { ...result, unmatchedByTypeMandat: undefined });
  } catch (error) {
    result.errors.push(String(error));
    log.error("Sync failed", { error });
  }

  return result;
}

/** True when a run changed what the "declarations" readers show: their cache must be purged. */
export function changedDeclarations(result: HATVPSyncResult): boolean {
  return (
    result.declarationsCreated +
      result.declarationsUpdated +
      result.declarationsUnpublished +
      result.declarationsRepublished +
      result.pendingDeclarationsChanged >
    0
  );
}

/**
 * Get HATVP stats
 */
export async function getHATVPStats() {
  const [totalDeclarations, politiciansWithDeclarations] = await Promise.all([
    db.declaration.count(),
    db.politician.count({
      where: { declarations: { some: {} } },
    }),
  ]);

  return {
    totalDeclarations,
    politiciansWithDeclarations,
  };
}
