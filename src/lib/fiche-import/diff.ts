import type { DatePrecision } from "@/generated/prisma";
import { isSameSourceUrl } from "@/lib/affairs/events/guard";
import { parsePartialDate } from "@/lib/mandates/dates";
import {
  DEPARTMENT_MANDATE_TYPES,
  MUNICIPAL_MANDATE_TYPES,
  REGION_MANDATE_TYPES,
} from "@/lib/security/schemas/mandate";
import type { FicheImportFieldChange } from "@/types/fiche-import";
import type { FicheImport, FicheImportAffair } from "./schema";

/**
 * How an import recognises what the base already holds, and what differs. Pure: the service
 * loads the rows, these functions compare them. A field the JSON leaves out is never a change:
 * omitting it keeps the stored value.
 */

export const EMPTY = "∅";

/** "2001", "2001-03" or "2001-03-25": a stored date read back at its precision. */
export function partialDateString(date: Date | null, precision: DatePrecision = "DAY"): string {
  if (!date) return EMPTY;
  const iso = date.toISOString();
  if (precision === "YEAR") return iso.slice(0, 4);
  if (precision === "MONTH") return iso.slice(0, 7);
  return iso.slice(0, 10);
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return EMPTY;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "boolean") return value ? "oui" : "non";
  return String(value);
}

// --- Mandates -------------------------------------------------------------------------------

type ImportMandate = FicheImport["mandates"][number];

const has = (list: readonly string[], value: string) => list.includes(value);

/** The territory that tells two mandates of one type apart, as the form asks for it. */
function territoryOf(input: {
  type: string;
  communeId?: string | null;
  departmentCode?: string | null;
  regionCode?: string | null;
  epciSiren?: string | null;
}): string {
  if (has(MUNICIPAL_MANDATE_TYPES, input.type)) return input.communeId ?? "";
  if (has(DEPARTMENT_MANDATE_TYPES, input.type)) return input.departmentCode ?? "";
  if (has(REGION_MANDATE_TYPES, input.type)) return input.regionCode ?? "";
  if (input.type === "PRESIDENT_INTERCOMMUNALITE") return input.epciSiren ?? "";
  return "";
}

export function importMandateKey(mandate: ImportMandate): string | null {
  const start = parsePartialDate(mandate.startDate);
  if (!start) return null;
  return `${mandate.type}|${territoryOf(mandate)}|${start.date.getTime()}`;
}

export type StoredMandate = {
  id: string;
  type: string;
  title: string;
  institution: string;
  departmentCode: string | null;
  startDate: Date;
  endDate: Date | null;
  endDatePrecision: DatePrecision;
  isCurrent: boolean;
  officialUrl: string | null;
  updatedAt: Date;
  localData: {
    communeId: string | null;
    regionCode: string | null;
    epciSiren: string | null;
  } | null;
};

export function storedMandateKey(mandate: StoredMandate): string {
  return `${mandate.type}|${territoryOf({
    type: mandate.type,
    communeId: mandate.localData?.communeId,
    departmentCode: mandate.departmentCode,
    regionCode: mandate.localData?.regionCode,
    epciSiren: mandate.localData?.epciSiren,
  })}|${mandate.startDate.getTime()}`;
}

export function diffMandate(stored: StoredMandate, input: ImportMandate): FicheImportFieldChange[] {
  const changes: FicheImportFieldChange[] = [];
  const push = (field: string, before: string, after: string) => {
    if (before !== after) changes.push({ field, before, after });
  };
  push("title", stored.title, input.title);
  push("institution", stored.institution, input.institution);
  const end = input.endDate ? parsePartialDate(input.endDate) : null;
  push(
    "endDate",
    partialDateString(stored.endDate, stored.endDatePrecision),
    end ? partialDateString(end.date, end.precision) : EMPTY
  );
  push("isCurrent", show(stored.isCurrent), show(input.isCurrent));
  if (input.officialUrl !== undefined) {
    push("officialUrl", show(stored.officialUrl), show(input.officialUrl));
  }
  return changes;
}

// --- Affairs --------------------------------------------------------------------------------

/** Fields an import can set on an affair, in the order the diff shows them. */
export const AFFAIR_DIFF_FIELDS = [
  "title",
  "description",
  "status",
  "category",
  "jurisdictionOrder",
  "involvement",
  "involvementNote",
  "subjectLabel",
  "subjectKind",
  "subjectNote",
  "isRelatedToMandate",
  "factsDate",
  "startDate",
  "verdictDate",
  "court",
  "caseNumber",
  "sentence",
  "appeal",
  "prisonMonths",
  "prisonFirmMonths",
  "fineAmount",
  "ineligibilityMonths",
  "ineligibilityFirmMonths",
  "communityService",
  "otherSentence",
] as const;

export type AffairDiffField = (typeof AFFAIR_DIFF_FIELDS)[number];

export type StoredAffair = { id: string } & Record<AffairDiffField, unknown>;

const AFFAIR_DATE_FIELDS: ReadonlySet<string> = new Set(["factsDate", "startDate", "verdictDate"]);

export function diffAffair(
  stored: StoredAffair,
  input: FicheImportAffair
): FicheImportFieldChange[] {
  const changes: FicheImportFieldChange[] = [];
  for (const field of AFFAIR_DIFF_FIELDS) {
    const next = (input as Record<string, unknown>)[field];
    if (next === undefined) continue;
    const current = stored[field];
    // show() reads a Prisma Decimal through its toString, as the form displays it.
    const before =
      AFFAIR_DATE_FIELDS.has(field) && current instanceof Date
        ? current.toISOString().slice(0, 10)
        : show(current);
    const after = show(next);
    if (before !== after) changes.push({ field, before, after });
  }
  return changes;
}

const normalizeTitle = (title: string) =>
  title
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * The stored affair an imported one designates: by reference when the JSON gives one (poligraphId
 * or slug), otherwise by title on the same profile, accents and case ignored.
 */
export function matchAffair<
  T extends { id: string; publicId: string | null; slug: string; title: string },
>(
  input: Pick<FicheImportAffair, "existing" | "title">,
  stored: readonly T[]
): { match: T | null; by: "reference" | "title" | null } {
  if (input.existing) {
    const ref = input.existing.trim();
    const match =
      stored.find((a) => a.publicId?.toUpperCase() === ref.toUpperCase()) ??
      stored.find((a) => a.slug === ref.toLowerCase()) ??
      null;
    return { match, by: match ? "reference" : null };
  }
  const title = normalizeTitle(input.title);
  const match = stored.find((a) => normalizeTitle(a.title) === title) ?? null;
  return { match, by: match ? "title" : null };
}

export function isKnownSource(url: string, storedUrls: readonly string[]): boolean {
  return storedUrls.some((stored) => isSameSourceUrl(stored, url));
}

// --- Events ---------------------------------------------------------------------------------

type ImportEvent = FicheImportAffair["events"][number];

export type StoredEvent = {
  id: string;
  type: string;
  date: Date;
  datePrecision: DatePrecision;
  dateEnd: Date | null;
  occurrence: string;
  outcome: string | null;
  title: string;
  court: string | null;
  description: string | null;
  sourceUrl: string | null;
  sourceTitle: string | null;
  sourceKind: string | null;
  incidental: boolean;
  corroborationUrl: string | null;
  status: string;
};

/** A step is its type on its date: two hearings of one trial differ by their dates. */
export function eventKey(event: {
  type: string;
  date: Date;
  datePrecision: DatePrecision;
}): string {
  return `${event.type}|${event.datePrecision}|${event.date.getTime()}`;
}

export function diffEvent(stored: StoredEvent, input: ImportEvent): FicheImportFieldChange[] {
  const changes: FicheImportFieldChange[] = [];
  const push = (field: string, before: unknown, after: unknown) => {
    const a = show(before);
    const b = show(after);
    if (a !== b) changes.push({ field, before: a, after: b });
  };
  push("dateEnd", stored.dateEnd, input.dateEnd ?? null);
  push("occurrence", stored.occurrence, input.occurrence);
  push("outcome", stored.outcome, input.outcome ?? null);
  push("title", stored.title, input.title);
  push("court", stored.court, input.court ?? null);
  push("description", stored.description, input.description ?? null);
  push("sourceUrl", stored.sourceUrl, input.sourceUrl ?? null);
  push("sourceTitle", stored.sourceTitle, input.sourceTitle ?? null);
  push("sourceKind", stored.sourceKind, input.sourceKind ?? null);
  push("incidental", stored.incidental, input.incidental ?? false);
  push("corroborationUrl", stored.corroborationUrl, input.corroborationUrl ?? null);
  return changes;
}
