import { db, type DbTransactionClient } from "@/lib/db";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";
import {
  maireChange,
  maireChangeDrafts,
  recordEvenements,
  type MaireChange,
} from "./territoire-evenements";
import { nextAliases } from "@/lib/mandates/aliases";
import { confirmedFromResourceUrl } from "@/lib/mandates/confirmation";
import { writeFileSync } from "node:fs";
import {
  DataSource,
  Judgement,
  MandateType,
  MatchMethod,
  PublicationStatus,
} from "@/generated/prisma";
import { parse } from "csv-parse/sync";
import type { MaireRNECSV, Phase2Simulation, RNESyncResult } from "./types";
import { HTTPClient } from "@/lib/api/http-client";
import { DATA_GOUV_RATE_LIMIT_MS } from "@/config/rate-limits";
import { NUANCE_POLITIQUE_MAPPING } from "@/config/labels";
import {
  IDENTITY_THRESHOLDS,
  NameFrequencyCache,
  resolveBatch,
  scoreCandidate,
} from "@/lib/identity";
import type { CachedPolitician, CandidateMatch } from "@/lib/identity";
import { normalizeText } from "@/lib/name-matching";
import { generateSlug } from "@/lib/utils";
import { isBeforeDelegation } from "@/lib/territoires/mairie-correction";
import {
  mandateLabels,
  mandateStartDate,
  parseMaireRows,
  sameCalendarDay,
  type ParsedMaireRow,
} from "./rne-parse";
import {
  canAdoptByName,
  compareHolder,
  couldDuplicate,
  describeNameRelation,
  decidePhase1Action,
  isCorrectedAfterRegister,
  decidePhase2Action,
  isChronologicallyClosable,
  isFurtherTerm,
  shouldRunStaleSweep,
  type HolderFacts,
} from "./rne-holder";
import { resolveRneResourceUrl, RNE_MAIRES_FRAGMENTS } from "./rne-resource";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("rne");

const client = new HTTPClient({ rateLimitMs: DATA_GOUV_RATE_LIMIT_MS });

/** Rows are written in chunks so one failure does not roll back the whole file. */
const UPSERT_BATCH_SIZE = 500;

/**
 * Party resolution stays suspended, and for its own reason.
 *
 * The mayor import regained the right to write once identity was settled on evidence: a
 * matching birth date, or an exact name inside one commune. `resolveParties` never made that
 * journey. It joins a party to a person through a commune code alone, with no notion of who
 * holds the mandate, which is exactly the shape of the bug the mayor import was cured of.
 */
function assertPartyResolutionSuspended(): void {
  throw new Error(
    "RNE_PARTY_WRITES_SUSPENDED: party resolution matches on a commune code with no identity " +
      "check. The mayor sync was corrected; this writer was not."
  );
}

/** Fetch and parse RNE maires CSV */
async function fetchRNECSV(): Promise<{ records: MaireRNECSV[]; url: string }> {
  // Résolue à chaque exécution : l'URL pinnée ici renvoyait 404, le nom du
  // fichier ayant perdu une lettre en plus de changer d'horodatage.
  const url = await resolveRneResourceUrl(RNE_MAIRES_FRAGMENTS);
  log.info(`Fetching RNE maires data from: ${url}`);

  const { data: csvText } = await client.getText(url);
  const records = parse(csvText, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    delimiter: ";",
    bom: true,
  }) as MaireRNECSV[];

  log.info(`Parsed ${records.length} maire records`);
  return { records, url };
}

// ============================================
// Phase 0: snapshot
// ============================================

interface MayorSnapshot {
  id: string;
  politicianId: string;
  localData: { communeId: string | null; rneExternalId: string | null } | null;
}

/**
 * The mayors we hold before the import, plus the communes we can legally reference.
 *
 * The snapshot is taken first because phase 3 needs to know which mandates existed *before* the
 * file was applied, and phase 1 has already overwritten them by then.
 */
async function snapshotCurrentMayors(): Promise<{
  mandates: MayorSnapshot[];
  knownCommuneIds: Set<string>;
}> {
  log.info("\n--- Phase 0: Snapshot current mayors from DB ---");

  const mandates = await db.mandate.findMany({
    where: {
      type: MandateType.MAIRE,
      isCurrent: true,
      localData: { isNot: null },
    },
    select: {
      id: true,
      politicianId: true,
      localData: { select: { communeId: true, rneExternalId: true } },
    },
  });
  log.info(`  Found ${mandates.length} current mayor mandates in DB`);

  const existingCommunes = await db.commune.findMany({ select: { id: true } });
  const knownCommuneIds = new Set(existingCommunes.map((c) => c.id));
  log.info(`  Loaded ${knownCommuneIds.size} existing communes for FK validation`);

  return { mandates, knownCommuneIds };
}

// ============================================
// Phase 1: upsert
// ============================================

interface UpsertCounts {
  /** Register row and current holder judged the same person: the mandate was refreshed. */
  same: number;
  /** A succession: the mandate we held was closed and the new holder created. */
  different: number;
  /** A mayor we already held under another source, now confirmed by the register. */
  adopted: number;
  /** Of those, the ones settled on an exact name because our profile had no birth date. */
  adoptedByName: number;
  /** A row the evidence does not let us decide. Nothing was written. */
  undecided: number;
  /** Brand-new profiles: nobody we hold matches this register row. */
  created: number;
  /** Further terms opened on a profile we already hold. No new person is published. */
  newTerms: number;
  /** Mandates Phase 1 closed, so the final report does not have to infer the number. */
  closed: number;
  /** Mandates Phase 1 already ruled on, which Phase 3 must not judge again. */
  handledInPhase1: Set<string>;
  /** One row per undecided commune, for the human who arbitrates them. */
  undecidedRows: UndecidedRow[];
  /** The rows that would become a brand-new profile, which Phase 2 then judges. */
  wouldCreate: ParsedMaireRow[];
  /** Successions Phase 1 wrote, for the "fil du territoire". */
  mayorChanges: MaireChange[];
  /** Ids of the profiles created PUBLISHED by this run, for the profile recompute request. */
  createdIds: string[];
  errors: string[];
}

/** What a human needs to arbitrate one undecided row, without opening a database client. */
type UndecidedRow = {
  inseeCode: string;
  commune: string;
  registre: string;
  base: string;
  raison: string;
  /** How the two surnames relate, so the file can be sorted instead of read. */
  nom: string;
  /** How the two first names relate. */
  prenom: string;
  /** Whether the birth dates agree, differ, or are missing on our side. */
  naissance: string;
};

type ExistingMaire = {
  mandateId: string;
  politicianId: string;
  mandateLocalId: string;
  startDate: Date;
  /** Origin and entry date of the mandate, for `isCorrectedAfterRegister`. */
  source: string | null;
  createdAt: Date;
  holder: HolderFacts;
  /** Le nom que porte la fiche et ceux qu'elle retient déjà, pour n'écrire qu'en cas de nouveauté. */
  names: { fullName: string; aliases: string[] };
};

/**
 * MandateLocal rows keyed by the INSEE code they were imported under.
 *
 * Split by `isCurrent` on purpose. Only a running occupancy can be the current holder: mixing
 * closed predecessors into that map lets one of them win and triggers an endless chain of
 * successions, a mayor more per run. But the closed ones are not noise either, so they get
 * their own map: 14 396 of our register-sourced mandates are closed, and when the register
 * names that same person again, reopening the mandate is the answer. Creating a profile
 * instead would publish the same mayor twice.
 */
async function loadByInsee(isCurrent: boolean): Promise<Map<string, ExistingMaire>> {
  const existing = new Map<string, ExistingMaire>();

  const rows = await db.mandateLocal.findMany({
    where: {
      rneExternalId: { not: null },
      // MAIRE only: the day another importer stamps an `rneExternalId` on a deputy-mayor's
      // local mandate, this would retitle it "Maire de X" and mark it current.
      mandate: { isCurrent, type: MandateType.MAIRE },
    },
    orderBy: { mandate: { startDate: "desc" } },
    select: {
      id: true,
      rneExternalId: true,
      mandate: {
        select: {
          id: true,
          politicianId: true,
          startDate: true,
          source: true,
          createdAt: true,
          politician: {
            select: {
              firstName: true,
              lastName: true,
              birthDate: true,
              fullName: true,
              aliases: true,
            },
          },
        },
      },
    },
  });

  for (const local of rows) {
    if (!local.rneExternalId) continue;
    // Most recent first, so the first row wins and later duplicates are ignored.
    if (existing.has(local.rneExternalId)) continue;
    existing.set(local.rneExternalId, {
      mandateId: local.mandate.id,
      politicianId: local.mandate.politicianId,
      mandateLocalId: local.id,
      // Needed by the chronology guard: closing a mandate on a date earlier than its own
      // start would be corrupt data.
      startDate: local.mandate.startDate,
      source: local.mandate.source,
      createdAt: local.mandate.createdAt,
      holder: local.mandate.politician,
      names: {
        fullName: local.mandate.politician.fullName,
        aliases: local.mandate.politician.aliases,
      },
    });
  }

  log.info(
    `  Loaded ${existing.size} ${isCurrent ? "current" : "closed"} MandateLocal records by INSEE code`
  );
  return existing;
}

/** A current mayor of a commune, under any source, register included. */
type CommuneIncumbent = {
  mandateId: string;
  mandateLocalId: string;
  startDate: Date;
  source: string | null;
  createdAt: Date;
  holder: HolderFacts;
};

/**
 * Current mayors keyed by commune, so Phase 1 can ask who holds a commune without a query per
 * row. The 2026 municipal results published about 1 300 mayors the register has not caught up
 * with yet; the register is authoritative, so those mandates are adopted rather than doubled.
 */
async function loadCurrentMayorsByCommune(): Promise<Map<string, CommuneIncumbent>> {
  const byCommune = new Map<string, CommuneIncumbent>();

  const rows = await db.mandateLocal.findMany({
    where: {
      communeId: { not: null },
      mandate: { type: MandateType.MAIRE, isCurrent: true },
    },
    orderBy: { mandate: { startDate: "desc" } },
    select: {
      id: true,
      communeId: true,
      mandate: {
        select: {
          id: true,
          startDate: true,
          source: true,
          createdAt: true,
          politician: { select: { firstName: true, lastName: true, birthDate: true } },
        },
      },
    },
  });

  for (const local of rows) {
    if (!local.communeId) continue;
    // A commune holding two current mayors exists in production. Most recent first.
    if (byCommune.has(local.communeId)) continue;
    byCommune.set(local.communeId, {
      mandateId: local.mandate.id,
      mandateLocalId: local.id,
      startDate: local.mandate.startDate,
      source: local.mandate.source,
      createdAt: local.mandate.createdAt,
      holder: local.mandate.politician,
    });
  }

  log.info(`  Loaded ${byCommune.size} current mayors by commune`);
  return byCommune;
}

async function updateExistingMaire(
  row: ParsedMaireRow,
  existing: {
    mandateId: string;
    politicianId: string;
    mandateLocalId: string;
    names: { fullName: string; aliases: string[] };
  },
  confirmedAt: Date | null
): Promise<void> {
  const { title, constituency } = mandateLabels(row);

  await db.mandate.update({
    where: { id: existing.mandateId },
    data: {
      title,
      constituency,
      departmentCode: row.deptCode,
      startDate: mandateStartDate(row),
      isCurrent: true,
      endDate: null,
      lastConfirmedAt: confirmedAt,
    },
  });

  await db.mandateLocal.update({
    where: { id: existing.mandateLocalId },
    data: { communeId: row.communeId, functionStart: row.functionStart },
  });

  // The register's rendering of the name, when it is not the one the profile carries. Same
  // person, other name: a married name, a regional form, a usage first name. Added, never
  // substituted, so the profile keeps its own name and becomes findable under both.
  const aliases = nextAliases(existing.names, row.fullName);

  // Safe now: this branch only runs when the holder was judged SAME. It used to run on every
  // row matched by INSEE code alone, which wrote the new mayor's civil status onto the old one.
  await db.politician.update({
    where: { id: existing.politicianId },
    data: {
      civility: row.civility,
      birthDate: row.birthDate,
      ...(aliases ? { aliases } : {}),
    },
  });
}

/**
 * `client` lets a caller run this inside its own transaction. A succession closes the
 * predecessor before creating the successor, and a slug collision or a dropped connection
 * between the two would leave the commune with no mayor at all.
 */
async function createMaire(
  row: ParsedMaireRow,
  verbose: boolean,
  confirmedAt: Date | null,
  client: DbTransactionClient = db
): Promise<string> {
  const { title, constituency } = mandateLabels(row);

  // Two mayors can share a name. The INSEE suffix keeps the second slug unique.
  const baseSlug = generateSlug(`${row.firstName} ${row.lastName}`);
  const taken = await client.politician.findUnique({
    where: { slug: baseSlug },
    select: { id: true },
  });
  const slug = taken ? `${baseSlug}-${row.inseeCode}` : baseSlug;

  const created = await client.politician.create({
    data: {
      slug,
      civility: row.civility,
      firstName: row.firstName,
      lastName: row.lastName,
      fullName: row.fullName,
      birthDate: row.birthDate,
      source: DataSource.RNE,
      publicationStatus: PublicationStatus.PUBLISHED,
      mandates: {
        create: {
          type: MandateType.MAIRE,
          title,
          institution: "Commune",
          constituency,
          departmentCode: row.deptCode,
          startDate: mandateStartDate(row),
          isCurrent: true,
          lastConfirmedAt: confirmedAt,
          source: DataSource.RNE,
          localData: {
            create: {
              communeId: row.communeId,
              functionStart: row.functionStart,
              rneExternalId: row.inseeCode,
            },
          },
        },
      },
    },
  });

  if (verbose) {
    log.info(`  Created politician: ${row.fullName} (${row.inseeCode}) -> ${created.id}`);
  }
  return created.id;
}

/**
 * A further term for someone we already hold, on their existing profile.
 *
 * A mayor re-elected in March 2026 has a closed 2020 mandate on file. Reopening that mandate
 * would overwrite its start date and erase the six years it records; creating a profile would
 * publish them twice. Measured on the register: 1 600 mayors of exactly this shape.
 */
async function createMaireTerm(
  row: ParsedMaireRow,
  politicianId: string,
  confirmedAt: Date | null,
  client: DbTransactionClient = db
): Promise<void> {
  const { title, constituency } = mandateLabels(row);

  await client.mandate.create({
    data: {
      politicianId,
      type: MandateType.MAIRE,
      title,
      institution: "Commune",
      constituency,
      departmentCode: row.deptCode,
      startDate: mandateStartDate(row),
      isCurrent: true,
      lastConfirmedAt: confirmedAt,
      source: DataSource.RNE,
      localData: {
        create: {
          communeId: row.communeId,
          functionStart: row.functionStart,
          rneExternalId: row.inseeCode,
        },
      },
    },
  });
}

/**
 * Day each commune's special delegation took office, the latest published one per commune. A
 * delegation is rare (a few a year): read in one bounded query.
 */
async function loadDelegationsByCommune(): Promise<Map<string, Date>> {
  const rows = await db.territoireEvenement.findMany({
    where: { type: "DELEGATION_SPECIALE", territoryType: "COM", status: "PUBLISHED" },
    orderBy: { occurredOn: "asc" },
    select: { territoryCode: true, occurredOn: true },
    take: 2000,
  });
  const byCommune = new Map<string, Date>();
  // Ascending: the latest delegation of a commune is the one left in the map.
  for (const row of rows) {
    if (row.territoryCode) byCommune.set(row.territoryCode, row.occurredOn);
  }
  return byCommune;
}

/** Why a register row was left untouched, as written in the undecided CSV. */
function skipReason(facts: {
  delegation: boolean;
  corrected: boolean;
  hasExisting: boolean;
  hasIncumbent: boolean;
  priorSame: boolean;
}): string {
  if (facts.delegation) return "délégation spéciale plus récente que le maire du registre";
  if (facts.corrected) return "correction manuelle plus récente que le registre";
  if (facts.hasExisting) return "mandat du registre";
  if (facts.hasIncumbent) return "maire en place";
  if (facts.priorSame) return "registre en retard";
  return "ancien mandat, identité incertaine";
}

/**
 * Write the parsed rows, one commune at a time, collecting failures instead of throwing.
 *
 * The decision of what to do with a row is `decidePhase1Action`, which writes nothing: this
 * loop gathers the evidence, asks, and executes. Every doubt lands on `skip`.
 */
async function upsertMaires(
  rows: ParsedMaireRow[],
  verbose: boolean,
  dryRun: boolean,
  duplicateCommuneIds: ReadonlySet<string>,
  confirmedAt: Date | null
): Promise<UpsertCounts> {
  const existingByInsee = await loadByInsee(true);
  const closedByInsee = await loadByInsee(false);
  const incumbentByCommune = await loadCurrentMayorsByCommune();
  const delegationByCommune = await loadDelegationsByCommune();
  const counts: UpsertCounts = {
    same: 0,
    different: 0,
    adopted: 0,
    adoptedByName: 0,
    undecided: 0,
    created: 0,
    newTerms: 0,
    closed: 0,
    handledInPhase1: new Set<string>(),
    undecidedRows: [],
    wouldCreate: [],
    mayorChanges: [],
    createdIds: [],
    errors: [],
  };

  for (let start = 0; start < rows.length; start += UPSERT_BATCH_SIZE) {
    for (const row of rows.slice(start, start + UPSERT_BATCH_SIZE)) {
      try {
        const incoming: HolderFacts = {
          firstName: row.firstName,
          lastName: row.lastName,
          birthDate: row.birthDate,
        };
        const endDate = row.functionStart ?? mandateStartDate(row);

        const existingMandate = existingByInsee.get(row.inseeCode) ?? null;
        const existingVerdict = existingMandate
          ? compareHolder(incoming, existingMandate.holder)
          : null;

        // A closed mandate for this commune. It never becomes `existingMandate`: assigning it
        // would null out the incumbent lookup below and let an out-of-date register revive a
        // former mayor beside the sitting one.
        const priorTerm = closedByInsee.get(row.inseeCode) ?? null;
        const priorVerdict = priorTerm ? compareHolder(incoming, priorTerm.holder) : null;
        const knownPersonId =
          priorTerm &&
          priorVerdict === "SAME" &&
          isFurtherTerm(priorTerm.startDate, mandateStartDate(row))
            ? priorTerm.politicianId
            : null;

        /** A new profile, or a further term on the profile we already hold. */
        const publish = async (tx: DbTransactionClient = db): Promise<string | null> => {
          if (knownPersonId) {
            await createMaireTerm(row, knownPersonId, confirmedAt, tx);
            return null;
          }
          return createMaire(row, verbose, confirmedAt, tx);
        };
        const noteSuccession = (previous: HolderFacts): void => {
          const change = maireChange(row, previous);
          if (change) counts.mayorChanges.push(change);
        };
        const countPublication = (): void => {
          if (knownPersonId) {
            counts.newTerms++;
          } else {
            counts.created++;
            counts.wouldCreate.push(row);
          }
        };

        // Only consulted when Phase 1 holds no register mandate and the commune resolved:
        // a lookup keyed on a null commune would match any mayor without one, and adopt a
        // stranger at random.
        const incumbent =
          !existingMandate && row.communeId !== null
            ? (incumbentByCommune.get(row.communeId) ?? null)
            : null;

        // The sitting mayor's verdict, with the one rule that settles an identity without a
        // birth date. Counted apart, because it is a rule and not a measurement.
        let incumbentVerdict = incumbent ? compareHolder(incoming, incumbent.holder) : null;
        let adoptedByName = false;
        if (
          incumbent &&
          incumbentVerdict &&
          canAdoptByName({
            verdict: incumbentVerdict,
            incoming,
            current: incumbent.holder,
            uniqueRegisterRow: !duplicateCommuneIds.has(row.inseeCode),
          })
        ) {
          incumbentVerdict = "SAME";
          adoptedByName = true;
        }

        // A special delegation replaced the council this row's mayor came from: nothing to write
        // until the register names the mayor of the partial election.
        const heldByDelegation =
          row.communeId !== null &&
          isBeforeDelegation(delegationByCommune.get(row.communeId) ?? null, row.functionStart);

        let action = decidePhase1Action({
          existing:
            existingMandate && existingVerdict
              ? {
                  verdict: existingVerdict,
                  closable: isChronologicallyClosable(existingMandate.startDate, endDate),
                  corrected: isCorrectedAfterRegister(existingMandate, confirmedAt),
                }
              : null,
          hasCommuneId: row.communeId !== null,
          incumbent: incumbent
            ? {
                verdict: incumbentVerdict!,
                closable: isChronologicallyClosable(incumbent.startDate, endDate),
                corrected: isCorrectedAfterRegister(incumbent, confirmedAt),
              }
            : null,
          priorTerm:
            priorTerm && priorVerdict
              ? {
                  verdict: priorVerdict,
                  furtherTerm: isFurtherTerm(priorTerm.startDate, mandateStartDate(row)),
                }
              : null,
        });

        if (heldByDelegation) action = "skip";

        switch (action) {
          case "update":
            if (!dryRun) await updateExistingMaire(row, existingMandate!, confirmedAt);
            counts.same++;
            break;

          case "close-and-create":
            if (!dryRun) {
              // One unit: a failed creation must not leave the commune without a mayor.
              const createdId = await db.$transaction(async (tx) => {
                await tx.mandate.update({
                  where: { id: existingMandate!.mandateId },
                  data: { isCurrent: false, endDate },
                });
                return publish(tx);
              });
              if (createdId) counts.createdIds.push(createdId);
            }
            counts.handledInPhase1.add(existingMandate!.mandateId);
            countPublication();
            noteSuccession(existingMandate!.holder);
            counts.different++;
            counts.closed++;
            break;

          case "adopt":
            // No `status` or `lastConfirmedAt` here: this ships before the schema gains them.
            if (!dryRun) {
              await db.mandate.update({
                where: { id: incumbent!.mandateId },
                data: { isCurrent: true, endDate: null, lastConfirmedAt: confirmedAt },
              });
              await db.mandateLocal.update({
                where: { id: incumbent!.mandateLocalId },
                data: { rneExternalId: row.inseeCode, functionStart: row.functionStart },
              });
            }
            counts.handledInPhase1.add(incumbent!.mandateId);
            counts.adopted++;
            if (adoptedByName) counts.adoptedByName++;
            break;

          case "close-incumbent-and-create":
            // The register is authoritative on who is mayor. Leaving this mandate current
            // would publish two mayors for one commune.
            if (!dryRun) {
              const createdId = await db.$transaction(async (tx) => {
                await tx.mandate.update({
                  where: { id: incumbent!.mandateId },
                  data: { isCurrent: false, endDate },
                });
                return publish(tx);
              });
              if (createdId) counts.createdIds.push(createdId);
            }
            counts.handledInPhase1.add(incumbent!.mandateId);
            countPublication();
            noteSuccession(incumbent!.holder);
            counts.closed++;
            break;

          case "new-term":
            if (!dryRun) await createMaireTerm(row, priorTerm!.politicianId, confirmedAt);
            counts.newTerms++;
            break;

          case "create":
            if (!dryRun) counts.createdIds.push(await createMaire(row, verbose, confirmedAt));
            counts.created++;
            counts.wouldCreate.push(row);
            break;

          case "skip": {
            // Every doubt lands here and writes nothing. The mandate we hold, if any, is
            // marked as handled so Phase 3 does not judge it again under another rule.
            if (existingMandate) counts.handledInPhase1.add(existingMandate.mandateId);
            if (incumbent) counts.handledInPhase1.add(incumbent.mandateId);
            const held = existingMandate?.holder ?? incumbent?.holder ?? priorTerm?.holder ?? null;
            counts.undecidedRows.push({
              inseeCode: row.inseeCode,
              commune: row.communeLabel ?? "",
              registre: `${row.firstName} ${row.lastName}`,
              base: held ? `${held.firstName ?? ""} ${held.lastName ?? ""}`.trim() : "",
              nom: describeNameRelation(row.lastName, held?.lastName ?? null),
              prenom: describeNameRelation(row.firstName, held?.firstName ?? null),
              naissance:
                held?.birthDate == null
                  ? "absente"
                  : sameCalendarDay(row.birthDate, held.birthDate)
                    ? "identique"
                    : "différente",
              raison: skipReason({
                delegation: heldByDelegation,
                corrected:
                  (existingMandate !== null &&
                    isCorrectedAfterRegister(existingMandate, confirmedAt)) ||
                  (incumbent !== null && isCorrectedAfterRegister(incumbent, confirmedAt)),
                hasExisting: existingMandate !== null,
                hasIncumbent: incumbent !== null,
                priorSame: priorVerdict === "SAME",
              }),
            });
            if (verbose) log.info(`  Indécis ${row.inseeCode}: ${row.lastName}`);
            counts.undecided++;
            break;
          }
        }
      } catch (err) {
        counts.errors.push(`Upsert failed for ${row.fullName} (${row.inseeCode}): ${err}`);
      }
    }

    if ((start + UPSERT_BATCH_SIZE) % 5000 < UPSERT_BATCH_SIZE) {
      log.info(`  Progress: ${Math.min(start + UPSERT_BATCH_SIZE, rows.length)}/${rows.length}`);
    }
  }

  return counts;
}

/** Where the undecided rows are written, so the human stop has a file and not a scrollback. */
const UNDECIDED_CSV_PATH = "data/rne-undecided.csv";

/** Write the undecided rows so they can be sorted, filtered and shared. */
function writeUndecidedCsv(rows: UndecidedRow[]): void {
  const escape = (value: string): string => `"${value.replace(/"/g, '""')}"`;
  const lines = [
    "code_insee,commune,nom_au_registre,nom_en_base,raison,nom,prenom,naissance",
    ...rows.map((row) =>
      [
        row.inseeCode,
        row.commune,
        row.registre,
        row.base,
        row.raison,
        row.nom,
        row.prenom,
        row.naissance,
      ]
        .map(escape)
        .join(",")
    ),
  ];

  try {
    writeFileSync(UNDECIDED_CSV_PATH, `${lines.join("\n")}\n`, "utf8");
    log.info(`  ${rows.length} indécis écrits dans ${UNDECIDED_CSV_PATH}`);
  } catch (error) {
    // A read-only filesystem is not a reason to fail a sync.
    log.error(`  Impossible d'écrire ${UNDECIDED_CSV_PATH}: ${error}`);
  }
}

/** The numbers Phase 1 reports, in the order a human reads them. */
function logPhase1Counts(counts: UpsertCounts, dryRun: boolean): void {
  const prefix = dryRun ? "  [DRY-RUN]" : " ";
  log.info(`${prefix} Même titulaire (SAME):     ${counts.same}`);
  log.info(`${prefix} Succession (DIFFERENT):    ${counts.different}`);
  log.info(`${prefix} Indécis (UNDECIDED):       ${counts.undecided}`);
  log.info(`${prefix} Adoptions:                 ${counts.adopted}`);
  log.info(`${prefix}   dont sur nom exact:      ${counts.adoptedByName}`);
  log.info(`${prefix} Fiches créées:             ${counts.created}`);
  log.info(`${prefix} Mandats sur fiche connue:  ${counts.newTerms}`);
  log.info(`${prefix} Erreurs:                   ${counts.errors.length}`);
}

// ============================================
// Phase 2: reconcile
// ============================================

/**
 * Fold the stubs this import just created into the politicians we already knew.
 *
 * A mayor who is also a deputy exists twice after phase 1: once nationally, once as an RNE stub.
 * The resolver decides; only a `SAME` judgement moves the mandates and deletes the stub.
 */
async function reconcileRNEStubs(
  communeNameByInsee: Map<string, string>,
  verbose: boolean
): Promise<{
  matched: number;
  drafted: number;
  draftedIds: string[];
  notFound: number;
  errors: string[];
}> {
  log.info("\n--- Phase 2: Reconcile new RNE Politicians with existing national Politicians ---");

  const rneOnlyPoliticians = await db.politician.findMany({
    where: {
      source: DataSource.RNE,
      externalIds: { none: {} },
      mandates: {
        some: {
          type: MandateType.MAIRE,
          isCurrent: true,
          localData: { isNot: null },
        },
      },
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      birthDate: true,
      mandates: {
        where: { type: MandateType.MAIRE, isCurrent: true },
        select: {
          id: true,
          departmentCode: true,
          localData: { select: { rneExternalId: true, communeId: true } },
        },
        take: 1,
      },
    },
  });

  log.info(`  Found ${rneOnlyPoliticians.length} RNE-only Politicians to reconcile`);
  if (rneOnlyPoliticians.length === 0)
    return { matched: 0, drafted: 0, draftedIds: [], notFound: 0, errors: [] };

  const politicianBySourceId = new Map<string, (typeof rneOnlyPoliticians)[number]>();
  const inputs = rneOnlyPoliticians.map((politician) => {
    const mandate = politician.mandates[0];
    const sourceId =
      mandate?.localData?.rneExternalId || mandate?.localData?.communeId || politician.id;
    politicianBySourceId.set(sourceId, politician);

    return {
      firstName: politician.firstName,
      lastName: politician.lastName,
      birthDate: politician.birthDate,
      source: DataSource.RNE,
      sourceId,
      department: mandate?.departmentCode || undefined,
      mandateType: MandateType.MAIRE,
      context: {
        commune: communeNameByInsee.get(mandate?.localData?.rneExternalId ?? "") ?? null,
      },
    };
  });

  const batchResult = await resolveBatch({
    sourceType: DataSource.RNE,
    inputs,
    // Phase 1 has already written these profiles, so they are in the table the resolver
    // screens against. Without this they match themselves at 0.98 and outrank the national
    // politician they exist to be folded into: measured on the first real run, 77 of 78
    // decisions pointed at the record being resolved, and nothing was ever merged or drafted.
    excludePoliticianIds: new Set(rneOnlyPoliticians.map((politician) => politician.id)),
    onProgress: (processed, total) => {
      if (processed % 5000 === 0 || processed === total) {
        log.info(`  Phase 2 progress: ${processed}/${total}`);
      }
    },
  });

  log.info(
    `  Phase 2 complete: ${batchResult.stats.matched} matched, ${batchResult.stats.review} review, ${batchResult.stats.notFound} not found, ${batchResult.stats.blocked} blocked`
  );

  // The identity facts of every candidate the resolver picked, so each decision gets a second
  // opinion from `compareHolder` instead of resting on the score alone.
  const candidateIds = [
    ...new Set(batchResult.results.map((r) => r.politicianId).filter((id): id is string => !!id)),
  ];
  const candidateFacts = new Map<string, HolderFacts>(
    (
      await db.politician.findMany({
        where: { id: { in: candidateIds } },
        select: { id: true, firstName: true, lastName: true, birthDate: true },
      })
    ).map((p) => [p.id, { firstName: p.firstName, lastName: p.lastName, birthDate: p.birthDate }])
  );

  const errors: string[] = [];
  let matched = 0;
  let drafted = 0;
  const draftedIds: string[] = [];
  let namesakes = 0;

  for (const result of batchResult.results) {
    const stub = politicianBySourceId.get(result.sourceId);
    if (!stub) continue;

    const candidate = result.politicianId ? candidateFacts.get(result.politicianId) : undefined;
    const action = decidePhase2Action(
      result.decision ?? null,
      candidate
        ? couldDuplicate(
            { firstName: stub.firstName, lastName: stub.lastName, birthDate: stub.birthDate },
            candidate
          )
        : true
    );

    if (action === "draft") {
      // The resolver sees a possible duplicate of someone we already hold. Publishing anyway
      // would put a second profile of a real person on the site, and nothing downstream
      // flags it. Unpublished, it waits for a human instead.
      try {
        await db.politician.update({
          where: { id: stub.id },
          data: { publicationStatus: PublicationStatus.DRAFT },
        });
        drafted++;
        draftedIds.push(stub.id);
        if (verbose) {
          log.info(
            `  Brouillon: ${stub.firstName} ${stub.lastName} ressemble à ${result.politicianId} [confiance=${result.confidence}]`
          );
        }
      } catch (err) {
        errors.push(`Draft failed for ${stub.firstName} ${stub.lastName}: ${err}`);
      }
      continue;
    }

    if (action !== "merge") {
      if (result.decision === Judgement.UNDECIDED) namesakes++;
      continue;
    }

    const existingPoliticianId = result.politicianId;
    if (!existingPoliticianId) continue;
    if (stub.id === existingPoliticianId) continue; // already the same record

    matched++;

    try {
      await db.mandate.updateMany({
        where: { politicianId: stub.id },
        data: { politicianId: existingPoliticianId },
      });
      await db.politician.delete({ where: { id: stub.id } });

      if (verbose) {
        log.info(
          `  Merged: RNE stub ${stub.id} (${stub.firstName} ${stub.lastName}) -> existing politician ${existingPoliticianId} [${result.method}, confidence=${result.confidence}]`
        );
      }
    } catch (err) {
      errors.push(`Merge failed for ${stub.firstName} ${stub.lastName}: ${err}`);
    }
  }

  log.info(`  Fusionnées puis supprimées : ${matched}`);
  log.info(`  Mises en brouillon         : ${drafted}`);
  log.info(`  Homonymes publiés          : ${namesakes}`);

  return {
    matched,
    drafted,
    draftedIds,
    notFound: batchResult.stats.notFound + batchResult.stats.blocked,
    errors,
  };
}

/**
 * What Phase 2 would decide about the profiles Phase 1 is about to create, without writing.
 *
 * `resolveBatch` cannot be used for this: its Phase C persists an `IdentityDecision` per input
 * (resolver.ts), and those rows are read back by later resolutions as a blocklist. A dry run
 * built on it would write thousands of decisions into production and pollute the very ledger
 * it set out to observe.
 *
 * So this replicates its Phase A and Phase B, and stops before Phase C. It is a copy, and a
 * copy drifts: if the screening, the sole-candidate boost or the thresholds move in
 * `resolver.ts`, this number stops describing the real run. It exists to answer one question
 * before writes are unlocked, namely how many freshly created profiles Phase 2 would merge
 * and then DELETE, which is irreversible.
 */
async function simulatePhase2(
  rows: ParsedMaireRow[],
  communeNameByInsee: Map<string, string>
): Promise<Phase2Simulation> {
  log.info("\n--- Phase 2 (simulation, aucune écriture) ---");
  const stats: Phase2Simulation = { matched: 0, review: 0, notFound: 0, blocked: 0 };
  if (rows.length === 0) return stats;

  const [allPoliticians, allDecisions] = await Promise.all([
    db.politician.findMany({
      select: {
        id: true,
        firstName: true,
        lastName: true,
        birthDate: true,
        civility: true,
        prominenceScore: true,
        mandates: {
          where: { departmentCode: { not: null } },
          select: { departmentCode: true },
        },
      },
    }),
    db.identityDecision.findMany({
      where: { sourceType: DataSource.RNE, supersededBy: null },
      orderBy: { decidedAt: "desc" },
    }),
  ]);

  let frequency: NameFrequencyCache | undefined;
  try {
    frequency = await NameFrequencyCache.loadFromDb();
  } catch (error) {
    log.error(`  Cache de fréquences indisponible, scoring hérité: ${error}`);
  }
  const fsContext = frequency
    ? {
        nameFrequency: frequency,
        totalRecords: frequency.totalRecords,
        uniqueNames: frequency.uniqueNames,
      }
    : undefined;

  const politicianMap = new Map<string, CachedPolitician[]>();
  for (const p of allPoliticians) {
    const key = normalizeText(p.lastName);
    const cached: CachedPolitician = {
      id: p.id,
      firstName: p.firstName,
      lastName: p.lastName,
      birthDate: p.birthDate,
      departments: p.mandates.map((m) => m.departmentCode).filter((d): d is string => d !== null),
      gender: p.civility === "Mme" ? "F" : p.civility === "M." ? "M" : null,
      prominenceScore: p.prominenceScore,
    };
    const existing = politicianMap.get(key);
    if (existing) existing.push(cached);
    else politicianMap.set(key, [cached]);
  }

  const decisionMap = new Map<string, typeof allDecisions>();
  for (const d of allDecisions) {
    const existing = decisionMap.get(d.sourceId);
    if (existing) existing.push(d);
    else decisionMap.set(d.sourceId, [d]);
  }

  for (const row of rows) {
    const input = {
      firstName: row.firstName,
      lastName: row.lastName,
      birthDate: row.birthDate,
      department: row.deptCode || undefined,
      context: { commune: communeNameByInsee.get(row.inseeCode) ?? null },
    };

    const candidates = politicianMap.get(normalizeText(row.lastName));
    if (!candidates || candidates.length === 0) {
      stats.notFound++;
      continue;
    }

    const priorDecisions = decisionMap.get(row.inseeCode) ?? [];
    const blockedIds = new Set(
      priorDecisions.filter((d) => d.judgement === Judgement.NOT_SAME).map((d) => d.politicianId)
    );
    const confirmedSame = priorDecisions.find(
      (d) => d.judgement === Judgement.SAME && d.confidence >= IDENTITY_THRESHOLDS.AUTO_MATCH
    );
    if (confirmedSame) {
      stats.matched++;
      continue;
    }

    const scored: CandidateMatch[] = candidates.map((c) =>
      scoreCandidate(input, c, blockedIds, fsContext)
    );
    const active = scored.filter((c) => !c.blocked).sort((a, b) => b.score - a.score);

    // Sole-candidate boost, as in resolveBatch: a single namesake is itself a signal.
    if (active.length === 1 && active[0]!.method === MatchMethod.NAME_ONLY) {
      active[0]!.score = Math.min(active[0]!.score + 0.05, 0.94);
    }

    if (scored.length > 0 && active.length === 0) {
      stats.blocked++;
      continue;
    }

    const best = active[0];
    if (!best || best.score < IDENTITY_THRESHOLDS.REVIEW) {
      stats.notFound++;
      continue;
    }

    const fsJudgement = best.fellegiSunter?.judgement;
    let judgement: Judgement | null;
    if (fsJudgement === Judgement.SAME) judgement = Judgement.SAME;
    else if (fsJudgement === Judgement.NOT_SAME) judgement = Judgement.NOT_SAME;
    else if (fsJudgement === Judgement.UNDECIDED) judgement = Judgement.UNDECIDED;
    else
      judgement =
        best.score >= IDENTITY_THRESHOLDS.AUTO_MATCH ? Judgement.SAME : Judgement.UNDECIDED;

    // Same predicate as the real Phase 2, second opinion compris, sinon la mesure dérive.
    const action = decidePhase2Action(
      judgement,
      couldDuplicate(
        { firstName: row.firstName, lastName: row.lastName, birthDate: row.birthDate },
        { firstName: best.firstName, lastName: best.lastName, birthDate: best.birthDate }
      )
    );
    if (action === "merge") stats.matched++;
    else if (action === "draft") stats.review++;
    else stats.notFound++;
  }

  log.info(`  Fiches qui seraient fusionnées puis SUPPRIMÉES : ${stats.matched}`);
  log.info(`  Fiches qui seraient mises en BROUILLON         : ${stats.review}`);
  log.info(`  Publiées, sans correspondance                  : ${stats.notFound}`);
  log.info(`  Bloquées par une décision NOT_SAME             : ${stats.blocked}`);
  return stats;
}

// ============================================
// Phase 3: close what left the file
// ============================================

/**
 * Report the mandates whose commune left the file. Nothing is written.
 *
 * This used to close them, stamped with `new Date()`. Two things were wrong with that, and both
 * are the same mistake the rest of this sync was corrected for.
 *
 * A commune missing from the register is a hole in the source, not the end of a mandate.
 * Batzendorf (67023) is absent from the August 2026 file and is a perfectly real commune: its
 * mayor was closed on 2026-09-27 for no reason but our own reading gap.
 *
 * And the end date was the millisecond the script ran. That is a fact about the script, not
 * about the mandate. Where a real end date exists, as with an option deadline, it is the one to
 * use; where none exists, there is nothing to write.
 *
 * The third state this wants is `UNCONFIRMED`, which the schema does not have yet. Until then
 * the honest behaviour is to count them and say so.
 */
async function reportStaleMandates(
  snapshot: MayorSnapshot[],
  seenCommuneIds: Set<string>,
  handledInPhase1: Set<string>
): Promise<{ closed: number; errors: string[] }> {
  log.info("\n--- Phase 3: mandats absents du registre (signalés, non fermés) ---");

  const stale = snapshot.filter((mandate) => {
    // Phase 1 already ruled on this mandate, doubts included. Redundant today, since a
    // mandate Phase 1 judged has its identifier in `seenCommuneIds` and the next line already
    // excludes it. Kept as a belt: the two exclusions rest on different facts, and the day
    // Phase 3 stops keying on the commune this is the one that still holds.
    if (handledInPhase1.has(mandate.id)) return false;
    const identifier = mandate.localData?.rneExternalId || mandate.localData?.communeId;
    return identifier && !seenCommuneIds.has(identifier);
  });

  log.info(`  ${stale.length} mandats dont la commune manque au registre`);
  log.info("  Aucune écriture : une absence de la source n'est pas une fin de mandat.");
  return { closed: 0, errors: [] };
}

/** Announce a large import on the platform feed. Never let this break the sync. */
async function recordPlatformUpdate(totalUpserted: number): Promise<void> {
  if (totalUpserted <= 100) return;

  try {
    await db.platformUpdate.create({
      data: {
        title: `${totalUpserted.toLocaleString("fr-FR")} maires mis à jour depuis le RNE`,
        type: "DATA_IMPORT",
        metadata: { count: totalUpserted, entity: "maires" },
      },
    });
  } catch {
    log.warn("Failed to create platform update entry");
  }
}

/**
 * Sync RNE maires data — 4-phase pipeline:
 *   Phase 0: Snapshot current mayors from DB (MAIRE mandates with MandateLocal)
 *   Phase 1: Parse CSV + upsert Politician + Mandate + MandateLocal (500-row batches)
 *   Phase 2: Reconcile newly created RNE Politicians against existing national Politicians
 *   Phase 3: Close stale mandates no longer in CSV
 *
 * Each phase is its own function. They used to be one 483-line body, which meant the parsing
 * could not be tested without a database and the phase boundaries existed only as comments.
 */
export async function syncRNEMaires(
  options: {
    dryRun?: boolean;
    limit?: number;
    verbose?: boolean;
  } = {}
): Promise<RNESyncResult> {
  const { dryRun = false, limit, verbose = false } = options;

  const { mandates: snapshot, knownCommuneIds } = await snapshotCurrentMayors();

  log.info("\n--- Phase 1: Parse CSV + upsert Politician + Mandate + MandateLocal ---");
  const { records, url: registerUrl } = await fetchRNECSV();
  // La date à laquelle le registre a AFFIRMÉ, pas celle où nous l'avons lu. Un fichier d'août
  // lu en septembre parle toujours d'août, et c'est sur cette date que se compare la fraîcheur
  // des sources.
  const registerConfirmedAt = confirmedFromResourceUrl(registerUrl);
  log.info(
    `  Registre publié le ${registerConfirmedAt ? registerConfirmedAt.toISOString().slice(0, 10) : "date illisible"}`
  );
  const toProcess = limit ? records.slice(0, limit) : records;
  log.info(`Processing ${toProcess.length} maires...`);

  const parsed = parseMaireRows(toProcess, knownCommuneIds);
  if (parsed.duplicatesDropped > 0) {
    log.info(
      `  Deduplicated: ${parsed.rows.length + parsed.duplicatesDropped} → ${parsed.rows.length} (${parsed.duplicatesDropped} duplicates)`
    );
  }

  const errors = [...parsed.errors];

  if (dryRun && verbose) {
    for (const row of parsed.rows.slice(0, 10)) {
      log.info(`  [DRY-RUN] ${row.fullName} (${row.inseeCode})`);
    }
  }

  // Phase 1 reads the same evidence and takes the same decisions in both modes; only the
  // writes are suppressed. A dry run whose branching differed from the real one would not
  // measure anything.
  const upserted = await upsertMaires(
    parsed.rows,
    verbose,
    dryRun,
    parsed.duplicateCommuneIds,
    registerConfirmedAt
  );
  errors.push(...upserted.errors);
  logPhase1Counts(upserted, dryRun);
  if (upserted.undecidedRows.length > 0) writeUndecidedCsv(upserted.undecidedRows);

  // Phase 2 folds the stubs Phase 1 just created into the politicians we already knew. A dry
  // run created none, so there is nothing to fold and the resolver would run on the previous
  // import's leftovers.
  // A dry run created no stub, so the real Phase 2 would have nothing to fold and would run
  // the resolver over the previous import's leftovers. It is simulated instead: the number of
  // merges is the one that needs validating, since a merge deletes the created profile.
  const reconciled = dryRun
    ? { matched: 0, drafted: 0, draftedIds: [] as string[], notFound: 0, errors: [] as string[] }
    : await reconcileRNEStubs(parsed.communeNameByInsee, verbose);
  const phase2Simulation = dryRun
    ? await simulatePhase2(upserted.wouldCreate, parsed.communeNameByInsee)
    : undefined;
  errors.push(...reconciled.errors);

  // A limited run has only read a slice of the register, so it cannot tell a commune that left
  // the file from one that sits past the limit.
  const closed = shouldRunStaleSweep({ limit })
    ? await reportStaleMandates(snapshot, parsed.seenCommuneIds, upserted.handledInPhase1)
    : { closed: 0, errors: [] as string[] };
  errors.push(...closed.errors);

  if (!shouldRunStaleSweep({ limit })) {
    log.info("\n--- Phase 3 ignorée : aperçu limité, le fichier lu est tronqué ---");
  }

  log.info(`\n${"=".repeat(50)}`);
  log.info(dryRun ? "Results (DRY-RUN, aucune écriture) :" : "Results:");
  log.info(`  Maires same:       ${upserted.same}`);
  log.info(`  Maires different:  ${upserted.different}`);
  log.info(`  Maires undecided:  ${upserted.undecided}`);
  log.info(`  Maires adopted:    ${upserted.adopted}`);
  log.info(`  Fiches créées:     ${upserted.created}`);
  log.info(`  Mandats sur fiche connue: ${upserted.newTerms}`);
  log.info(`  Mandates closed:   ${upserted.closed + closed.closed}`);
  log.info(`  Politicians matched: ${reconciled.matched}`);
  log.info(`  Politicians not found: ${reconciled.notFound}`);
  log.info(`  Errors: ${errors.length}`);

  if (!dryRun) {
    // What actually changed. Counting `same` too would announce 21 000 untouched mayors as an
    // update on every run.
    await recordPlatformUpdate(upserted.created + upserted.newTerms + upserted.adopted);

    // Profiles published by Phase 1 and drafted by Phase 2, in one request after both. A stub
    // Phase 2 merged and deleted resolves to no profile, so the refresh has nothing to build.
    const statusChanged = [...upserted.createdIds, ...reconciled.draftedIds];
    if (statusChanged.length > 0) {
      await requestProfileRefresh({ politicianIds: statusChanged }, "sync:rne");
    }

    // After Phase 2: whether a new mayor is public is only settled once the stubs are folded.
    await recordEvenements(await maireChangeDrafts(upserted.mayorChanges));
  }

  return {
    success: errors.length === 0,
    // People, not mandates: a further term on a profile we already hold creates nobody.
    officialsCreated: upserted.created,
    officialsUpdated: upserted.same + upserted.adopted,
    officialsClosed: upserted.closed + closed.closed,
    mandatesCreated: upserted.created + upserted.newTerms,
    mandatesUpdated: upserted.same + upserted.adopted,
    mandatesClosed: upserted.closed + closed.closed,
    politiciansMatched: reconciled.matched,
    politiciansNotFound: reconciled.notFound,
    errors,
    phase2Simulation,
  };
}

// ============================================
// Party resolution
// ============================================

const ENRICHED_COMMUNES_CSV_URL =
  "https://www.data.gouv.fr/api/1/datasets/r/ea5d6bc3-37d0-4884-a437-155a90c3e05f";

/**
 * Resolve party affiliations for maires using:
 * 1. Enriched communes CSV (data.gouv.fr) → nuance_politique → NUANCE_POLITIQUE_MAPPING → partyId
 * 2. Inherit from Politician.currentPartyId if already set on a matched national politician
 */
export async function resolveParties(options: { verbose?: boolean } = {}): Promise<{
  fromNuance: number;
  fromPolitician: number;
  unmapped: string[];
}> {
  assertPartyResolutionSuspended();
  const { verbose = false } = options;

  // Step 1: Fetch enriched communes CSV and build inseeCode → nuanceCode map
  log.info(`Fetching enriched communes from: ${ENRICHED_COMMUNES_CSV_URL}`);
  const { data: csvText } = await client.getText(ENRICHED_COMMUNES_CSV_URL);
  const enrichedRows = parse(csvText, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    delimiter: ",",
    bom: true,
  }) as Array<{
    cog_commune: string;
    nuance_politique: string;
    famille_nuance: string;
  }>;

  const nuanceMap = new Map<string, string>();
  for (const row of enrichedRows) {
    const code = row.cog_commune?.trim();
    const nuance = row.nuance_politique?.trim();
    if (code && nuance && nuance !== "NC" && nuance !== "LNC" && nuance !== "") {
      nuanceMap.set(code, nuance);
    }
  }
  log.info(`  Built nuance map: ${nuanceMap.size} communes with political nuance`);

  // Step 2: Pre-load parties by shortName for O(1) lookup
  const parties = await db.party.findMany({
    select: { id: true, shortName: true },
  });
  const partyByShortName = new Map<string, string>();
  for (const p of parties) {
    if (p.shortName) partyByShortName.set(p.shortName, p.id);
  }

  // Step 3: Find current MAIRE mandates where politician has no currentPartyId
  const mandates = await db.mandate.findMany({
    where: {
      type: MandateType.MAIRE,
      isCurrent: true,
      localData: { isNot: null },
      politician: { currentPartyId: null },
    },
    select: {
      id: true,
      politicianId: true,
      localData: { select: { rneExternalId: true } },
    },
  });

  log.info(`  Found ${mandates.length} maires without party to resolve`);

  let fromNuance = 0;
  const fromPolitician = 0;
  const unmappedNuances = new Set<string>();

  // Build batched updates: Map<partyId, politicianIds[]>
  const updatesByParty = new Map<string, string[]>();

  for (const mandate of mandates) {
    const rneId = mandate.localData?.rneExternalId;
    if (!rneId) continue;

    const nuance = nuanceMap.get(rneId);
    if (!nuance) continue;

    const shortName = NUANCE_POLITIQUE_MAPPING[nuance];
    if (!shortName) {
      unmappedNuances.add(`${nuance} (no mapping)`);
      continue;
    }

    const partyId = partyByShortName.get(shortName);
    if (!partyId) {
      unmappedNuances.add(`${nuance} → ${shortName} (no party in DB)`);
      continue;
    }

    const list = updatesByParty.get(partyId) || [];
    list.push(mandate.politicianId);
    updatesByParty.set(partyId, list);
    fromNuance++;
  }

  // Step 4: Batch UPDATE Politician.currentPartyId grouped by partyId
  for (const [partyId, politicianIds] of updatesByParty) {
    await db.politician.updateMany({
      where: { id: { in: politicianIds } },
      data: { currentPartyId: partyId },
    });
  }

  if (verbose && unmappedNuances.size > 0) {
    log.info(`  Unmapped nuances:`);
    for (const n of unmappedNuances) {
      log.info(`    - ${n}`);
    }
  }

  log.info(
    `  Party resolution complete: ${fromNuance} from nuance, ${fromPolitician} from politician, ${unmappedNuances.size} unmapped nuance codes`
  );

  return { fromNuance, fromPolitician, unmapped: [...unmappedNuances] };
}

/**
 * Get RNE sync statistics (queries Mandate + MandateLocal tables)
 */
export async function getRNEStats() {
  const totalMaires = await db.mandate.count({
    where: { type: MandateType.MAIRE, localData: { isNot: null } },
  });
  const totalWithNationalPresence = await db.mandate.count({
    where: {
      type: MandateType.MAIRE,
      localData: { isNot: null },
      politician: { externalIds: { some: {} } },
    },
  });
  const totalCurrent = await db.mandate.count({
    where: { type: MandateType.MAIRE, isCurrent: true, localData: { isNot: null } },
  });

  return { totalMaires, totalWithNationalPresence, totalCurrent };
}
