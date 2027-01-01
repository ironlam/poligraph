import { createHash } from "node:crypto";
import type { SpeakingTimeCategory, SpeakingTimeReleaseKind } from "@/generated/prisma";
import {
  ARCOM_ACCEPTED_LICENSE,
  ARCOM_DATA_GOUV_ORGANIZATION_ID,
  SPEAKING_TIME_DATASET_RULES,
  SPEAKING_TIME_PERSON_OVERRIDES,
  type SpeakingTimeDatasetRule,
} from "@/config/speaking-time";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import {
  downloadDataGouvFile,
  listOrganizationDatasets,
  type DataGouvDataset,
} from "@/lib/api/data-gouv";
import { isMissingTableError } from "@/lib/data/commune-population";
import { db } from "@/lib/db";
import {
  decideSpeakingTimeLink,
  politicianSpeakingTimeKey,
  type LinkCandidate,
  type LinkDecision,
} from "@/lib/speaking-time/link";
import {
  decodeArcomFile,
  parseCampaignLong,
  parseCampaignPeriod,
  parseMonthlyMatrix,
  resolveMonthlyPeriods,
  speakingTimePersonKey,
  campaignPersonKey,
  SpeakingTimeShapeError,
  type Period,
} from "@/lib/speaking-time/parse";

/**
 * Import of the Arcom speaking-time files from data.gouv.fr.
 *
 * A file is rewritten only when its bytes change (SHA-256), and a label's link only when its
 * decision changes, so a second run on the same files writes nothing and reports `changed: false`:
 * the caller purges the cache only then. A file whose shape is not the expected one stops the
 * whole import before any write.
 */

/** The largest monthly file measured on 2027-01-01 weighs 231 KB. */
const MAX_FILE_BYTES = 20 * 1024 * 1024;

type PlannedRow = {
  personKey: string;
  affiliation: string | null;
  service: string;
  programType: string | null;
  category: SpeakingTimeCategory;
  seconds: number;
};

type PlannedFile = {
  resourceId: string;
  datasetId: string;
  datasetSlug: string;
  title: string;
  url: string;
  kind: SpeakingTimeReleaseKind;
  electionSlug: string | null;
  period: Period;
  publishedAt: Date;
  checksum: string;
  rows: PlannedRow[];
  labels: Map<string, string>;
};

export type SpeakingTimeFileReport = {
  title: string;
  kind: SpeakingTimeReleaseKind;
  status: "new" | "changed" | "unchanged" | "skipped";
  reason?: string;
  rows?: number;
};

export type SpeakingTimeSyncReport = {
  tableReady: boolean;
  datasets: string[];
  files: SpeakingTimeFileReport[];
  blockers: string[];
  links: Record<LinkDecision["status"], number>;
  /** Labels whose decision changes with this run, for review before writing. */
  linkChanges: Array<{ label: string; status: LinkDecision["status"]; slug: string | null }>;
  written: { files: number; links: number };
  changed: boolean;
};

function matchingRule(dataset: DataGouvDataset): SpeakingTimeDatasetRule | null {
  if (dataset.organization?.id !== ARCOM_DATA_GOUV_ORGANIZATION_ID) return null;
  if (dataset.license !== ARCOM_ACCEPTED_LICENSE) return null;
  return SPEAKING_TIME_DATASET_RULES.find((rule) => rule.slug.test(dataset.slug)) ?? null;
}

function isCsv(resource: { format?: string | null; url: string }): boolean {
  return resource.format?.toLowerCase() === "csv" || /\.csv$/i.test(resource.url);
}

function toDate(isoDay: string): Date {
  return new Date(`${isoDay}T00:00:00.000Z`);
}

function parseFile(kind: SpeakingTimeReleaseKind, text: string) {
  const labels = new Map<string, string>();
  const rows: PlannedRow[] = [];
  if (kind === "MONTHLY") {
    for (const row of parseMonthlyMatrix(text)) {
      const personKey = speakingTimePersonKey(row.label);
      labels.set(personKey, row.label);
      rows.push({
        personKey,
        affiliation: row.affiliation,
        service: row.service,
        programType: row.programType,
        category: "PAROLE",
        seconds: row.seconds,
      });
    }
  } else {
    for (const row of parseCampaignLong(text)) {
      const personKey = campaignPersonKey(row.label);
      labels.set(personKey, row.label);
      rows.push({
        personKey,
        affiliation: null,
        service: row.service,
        programType: null,
        category: row.category,
        seconds: row.seconds,
      });
    }
  }
  return { rows: rows.filter((row) => row.personKey !== ""), labels };
}

async function loadStoredReleases() {
  try {
    const releases = await db.speakingTimeRelease.findMany({
      select: { resourceId: true, checksum: true },
    });
    return {
      tableReady: true,
      checksums: new Map(releases.map((r) => [r.resourceId, r.checksum])),
    };
  } catch (error) {
    if (!isMissingTableError(error)) throw error;
    return { tableReady: false, checksums: new Map<string, string>() };
  }
}

/** Published profiles by name key. Read once per run (about 50,000 short rows). */
async function loadLinkCandidates() {
  const politicians = await db.politician.findMany({
    where: PUBLIC_POLITICIAN_WHERE,
    select: { id: true, slug: true, firstName: true, lastName: true },
  });
  const byKey = new Map<string, LinkCandidate[]>();
  const bySlug = new Map<string, string>();
  for (const politician of politicians) {
    const key = politicianSpeakingTimeKey(politician);
    byKey.set(key, [...(byKey.get(key) ?? []), { id: politician.id, slug: politician.slug }]);
    bySlug.set(politician.slug, politician.id);
  }
  return { byKey, bySlug };
}

export async function syncSpeakingTime(options: {
  write: boolean;
}): Promise<SpeakingTimeSyncReport> {
  const datasets = (await listOrganizationDatasets(ARCOM_DATA_GOUV_ORGANIZATION_ID)).flatMap(
    (dataset) => {
      const rule = matchingRule(dataset);
      return rule ? [{ dataset, rule }] : [];
    }
  );
  const stored = await loadStoredReleases();
  const report: SpeakingTimeSyncReport = {
    tableReady: stored.tableReady,
    datasets: datasets.map(({ dataset }) => dataset.slug),
    files: [],
    blockers: [],
    links: { AUTO: 0, OVERRIDE: 0, AMBIGUOUS: 0, NONE: 0 },
    linkChanges: [],
    written: { files: 0, links: 0 },
    changed: false,
  };

  const planned: PlannedFile[] = [];
  for (const { dataset, rule } of datasets) {
    const csv = dataset.resources.filter(isCsv);
    const monthly = rule.kind === "MONTHLY" ? resolveMonthlyPeriods(csv.map((r) => r.title)) : null;
    for (const resource of csv) {
      if (!rule.resourceTitle.test(resource.title)) continue;
      const period = monthly ? monthly.get(resource.title) : parseCampaignPeriod(resource.title);
      if (!period) {
        report.files.push({
          title: resource.title,
          kind: rule.kind,
          status: "skipped",
          reason: "période illisible dans le titre",
        });
        continue;
      }
      const bytes = await downloadDataGouvFile(resource.url, MAX_FILE_BYTES);
      const checksum = createHash("sha256").update(bytes).digest("hex");
      const previous = stored.checksums.get(resource.id);
      if (previous === checksum) {
        report.files.push({ title: resource.title, kind: rule.kind, status: "unchanged" });
        continue;
      }
      try {
        const { rows, labels } = parseFile(rule.kind, decodeArcomFile(bytes));
        planned.push({
          resourceId: resource.id,
          datasetId: dataset.id,
          datasetSlug: dataset.slug,
          title: resource.title,
          url: resource.url,
          kind: rule.kind,
          electionSlug: rule.electionSlug,
          period,
          publishedAt: new Date(resource.last_modified),
          checksum,
          rows,
          labels,
        });
        report.files.push({
          title: resource.title,
          kind: rule.kind,
          status: previous === undefined ? "new" : "changed",
          rows: rows.length,
        });
      } catch (error) {
        if (!(error instanceof SpeakingTimeShapeError)) throw error;
        report.blockers.push(`${resource.title} : ${error.message}`);
      }
    }
  }

  // Every label is decided again on each run: a profile published or renamed since the last run
  // changes the decision. Only the decisions that differ from the stored ones are written.
  const storedPersons = stored.tableReady
    ? await db.speakingTimePerson.findMany({
        select: { personKey: true, label: true, politicianId: true, linkStatus: true },
      })
    : [];
  const labels = new Map(storedPersons.map((person) => [person.personKey, person.label]));
  for (const file of planned) for (const [key, label] of file.labels) labels.set(key, label);
  const candidates = await loadLinkCandidates();
  const storedByKey = new Map(storedPersons.map((person) => [person.personKey, person]));
  const slugById = new Map([...candidates.bySlug].map(([slug, id]) => [id, slug]));
  const personWrites: Array<{ personKey: string; label: string } & LinkDecision> = [];
  for (const [personKey, label] of labels) {
    const decision = decideSpeakingTimeLink(
      personKey,
      candidates.byKey.get(personKey) ?? [],
      SPEAKING_TIME_PERSON_OVERRIDES,
      candidates.bySlug
    );
    report.links[decision.status]++;
    const previous = storedByKey.get(personKey);
    if (
      previous?.label === label &&
      previous.politicianId === decision.politicianId &&
      previous.linkStatus === decision.status
    ) {
      continue;
    }
    personWrites.push({ personKey, label, ...decision });
    if (previous?.politicianId !== decision.politicianId) {
      report.linkChanges.push({
        label,
        status: decision.status,
        slug: decision.politicianId ? (slugById.get(decision.politicianId) ?? null) : null,
      });
    }
  }

  if (!options.write) return report;
  if (!stored.tableReady) {
    throw new Error("Tables SpeakingTime absentes : appliquer la migration d'abord.");
  }
  if (report.blockers.length) {
    throw new Error(`Import refusé :\n- ${report.blockers.join("\n- ")}`);
  }

  for (const person of personWrites) {
    await db.speakingTimePerson.upsert({
      where: { personKey: person.personKey },
      create: {
        personKey: person.personKey,
        label: person.label,
        politicianId: person.politicianId,
        linkStatus: person.status,
      },
      update: { label: person.label, politicianId: person.politicianId, linkStatus: person.status },
    });
  }
  report.written.links = personWrites.length;

  for (const file of planned) {
    await db.$transaction(async (tx) => {
      const release = await tx.speakingTimeRelease.upsert({
        where: { resourceId: file.resourceId },
        create: {
          resourceId: file.resourceId,
          datasetId: file.datasetId,
          datasetSlug: file.datasetSlug,
          title: file.title,
          url: file.url,
          kind: file.kind,
          electionSlug: file.electionSlug,
          periodStart: toDate(file.period.start),
          periodEnd: toDate(file.period.end),
          publishedAt: file.publishedAt,
          checksum: file.checksum,
          rowCount: file.rows.length,
        },
        update: {
          title: file.title,
          url: file.url,
          periodStart: toDate(file.period.start),
          periodEnd: toDate(file.period.end),
          publishedAt: file.publishedAt,
          checksum: file.checksum,
          rowCount: file.rows.length,
        },
        select: { id: true },
      });
      await tx.speakingTime.deleteMany({ where: { releaseId: release.id } });
      await tx.speakingTime.createMany({
        data: file.rows.map((row) => ({ ...row, releaseId: release.id })),
      });
    });
  }
  report.written.files = planned.length;
  report.changed = report.written.files > 0 || report.written.links > 0;
  return report;
}
