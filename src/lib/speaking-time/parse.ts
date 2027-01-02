import { parse } from "csv-parse/sync";
import {
  SPEAKING_TIME_EXECUTIVE_AFFILIATIONS,
  SPEAKING_TIME_EXECUTIVE_PATTERN,
  SPEAKING_TIME_PRESIDENT_OUTSIDE_DEBATE_AFFILIATION,
} from "@/config/speaking-time";

/**
 * Parsers of the Arcom speaking-time files published on data.gouv.fr. Pure: text in, rows out.
 *
 * Two shapes exist. The monthly files are a matrix: one row per personality, one column per
 * antenna and programme type. The campaign files are long: one row per antenna, candidate and kind
 * of time. Each parser checks the shape it expects and throws `SpeakingTimeShapeError` otherwise:
 * a file that changed shape is never read by guesswork.
 */

export class SpeakingTimeShapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpeakingTimeShapeError";
  }
}

export type MonthlyRow = {
  label: string;
  affiliation: string | null;
  service: string;
  programType: string;
  seconds: number;
};

export type CampaignCategory = "CANDIDAT" | "SOUTIENS" | "ANTENNE";

export type CampaignRow = {
  label: string;
  service: string;
  category: CampaignCategory;
  seconds: number;
};

export type Period = { start: string; end: string };

const PROGRAM_TYPES = new Set(["JTF", "MAG", "PROG"]);

const KNOWN_EXECUTIVE_AFFILIATIONS = new Set([
  ...SPEAKING_TIME_EXECUTIVE_AFFILIATIONS,
  SPEAKING_TIME_PRESIDENT_OUTSIDE_DEBATE_AFFILIATION,
]);

/** Normalised name: lower case, no accents, letters and single spaces only. */
export function speakingTimePersonKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim()
    .replace(/ +/g, " ");
}

/**
 * Key of a campaign label. The campaign files write "Prénom NOM" ("Marine LE PEN"), the monthly
 * files and the profile keys "NOM Prénom": the trailing words in capitals move to the front, so
 * both formats give the same key.
 */
export function campaignPersonKey(label: string): string {
  const words = label.trim().split(/\s+/);
  const isCapitals = (word: string) => /\p{Lu}{2}/u.test(word) && word === word.toUpperCase();
  let split = words.length;
  while (split > 0 && isCapitals(words[split - 1]!)) split--;
  if (split === 0 || split === words.length) return speakingTimePersonKey(label);
  return speakingTimePersonKey([...words.slice(split), ...words.slice(0, split)].join(" "));
}

/** "01:02:03" to seconds; "-", "" and "00:00:00" to 0; anything else to null. */
export function parseDuration(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === "-") return 0;
  const match = /^(\d{1,4}):([0-5]\d):([0-5]\d)$/.exec(trimmed);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/**
 * The files come in UTF-8 (monthly) or Windows-1252 (the 2022 campaign), without saying which.
 * A strict UTF-8 decode fails on a Windows-1252 accent, which picks the other one.
 */
export function decodeArcomFile(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return text.replace(/^\uFEFF/, "");
}

function readCsv(text: string): string[][] {
  return parse(text, {
    delimiter: ";",
    relax_column_count: true,
    skip_empty_lines: true,
    trim: true,
  }) as string[][];
}

/**
 * Monthly matrix. Row 1: empty, "Appartenance", then one antenna per column. Row 2: service type.
 * Row 3: "Type d'émission", "-", then JTF, MAG or PROG per column. Then one row per personality.
 * An empty cell ("-") is no figure, not a zero: it produces no row.
 */
export function parseMonthlyMatrix(text: string): MonthlyRow[] {
  const table = readCsv(text);
  const [services, , types, ...people] = table;
  if (!services || !types || services[1] !== "Appartenance" || !/^Type d/.test(types[0] ?? "")) {
    throw new SpeakingTimeShapeError("Fichier mensuel : en-têtes inattendus");
  }
  const columns = services.slice(2).map((service, index) => ({
    service,
    programType: types[index + 2] ?? "",
  }));
  if (
    columns.length === 0 ||
    columns.some((c) => !c.service || !PROGRAM_TYPES.has(c.programType))
  ) {
    throw new SpeakingTimeShapeError("Fichier mensuel : colonnes d'antenne ou de type inattendues");
  }
  const rows: MonthlyRow[] = [];
  for (const person of people) {
    const label = person[0] ?? "";
    if (!label) continue;
    // A short row is a truncated file, not empty cells: refused rather than read as zeros.
    if (person.length < services.length) {
      throw new SpeakingTimeShapeError(`Ligne incomplète pour ${label}`);
    }
    const affiliation = person[1] && person[1] !== "-" ? person[1] : null;
    // A renamed executive label would be added up as a party in the party view: refused before
    // any write, until src/config/speaking-time.ts says where it belongs.
    if (
      affiliation !== null &&
      SPEAKING_TIME_EXECUTIVE_PATTERN.test(affiliation) &&
      !KNOWN_EXECUTIVE_AFFILIATIONS.has(affiliation)
    ) {
      throw new SpeakingTimeShapeError(`Appartenance de l'exécutif inconnue : ${affiliation}`);
    }
    columns.forEach((column, index) => {
      const seconds = parseDuration(person[index + 2] ?? "");
      if (seconds === null) {
        throw new SpeakingTimeShapeError(`Durée illisible pour ${label} : ${person[index + 2]}`);
      }
      if (seconds > 0) rows.push({ label, affiliation, ...column, seconds });
    });
  }
  return rows;
}

const CAMPAIGN_CATEGORIES: Record<string, CampaignCategory> = {
  candidat: "CANDIDAT",
  soutiens: "SOUTIENS",
  antenne: "ANTENNE",
};

/**
 * Campaign file. Columns: Service, Circonscription, Candidat, Type de temps, then one duration
 * column ("Durée") or one per time slot ("Durée (tranche 6h-9h)"), each followed by a percentage.
 * The slots are added up; the "Total" rows are dropped, since they repeat the others. Only the
 * national rows are kept.
 */
export function parseCampaignLong(text: string): CampaignRow[] {
  const [header, ...lines] = readCsv(text);
  const normalized = (header ?? []).map((cell) => speakingTimePersonKey(cell));
  const serviceIndex = normalized.indexOf("service");
  const scopeIndex = normalized.indexOf("circonscription");
  const candidateIndex = normalized.indexOf("candidat");
  const kindIndex = normalized.indexOf("type de temps");
  const durationIndexes = normalized.flatMap((cell, index) => (/^duree/.test(cell) ? [index] : []));
  if (serviceIndex < 0 || candidateIndex < 0 || kindIndex < 0 || durationIndexes.length === 0) {
    throw new SpeakingTimeShapeError("Fichier de campagne : en-têtes inattendus");
  }
  const rows: CampaignRow[] = [];
  const lastDuration = Math.max(...durationIndexes);
  for (const line of lines) {
    if (line.length <= lastDuration) {
      throw new SpeakingTimeShapeError(`Ligne incomplète : ${line.join(";")}`);
    }
    const kind = speakingTimePersonKey(line[kindIndex] ?? "");
    const category = CAMPAIGN_CATEGORIES[kind];
    if (!category) {
      if (kind.startsWith("total")) continue;
      throw new SpeakingTimeShapeError(`Type de temps inconnu : ${line[kindIndex]}`);
    }
    if (scopeIndex >= 0 && !/national/i.test(line[scopeIndex] ?? "")) continue;
    let seconds = 0;
    for (const index of durationIndexes) {
      const value = parseDuration(line[index] ?? "");
      if (value === null) {
        throw new SpeakingTimeShapeError(`Durée illisible : ${line[index]}`);
      }
      seconds += value;
    }
    const label = line[candidateIndex] ?? "";
    const service = line[serviceIndex] ?? "";
    if (!label || !service) continue;
    if (seconds > 0) rows.push({ label, service, category, seconds });
  }
  return rows;
}

const MONTHS: ReadonlyArray<[RegExp, number]> = [
  [/^janv?(ier)?$/, 1],
  [/^f[eé]vr?(ier)?$/, 2],
  [/^mars$/, 3],
  [/^avr(il)?$/, 4],
  [/^mai$/, 5],
  [/^juin$/, 6],
  [/^juil(let)?$/, 7],
  [/^ao[uû]t?$/, 8],
  [/^sept?(embre)?$/, 9],
  [/^oct(obre)?$/, 10],
  [/^nov(embre)?$/, 11],
  [/^d[eé]c(embre)?$/, 12],
];

function monthNumber(token: string): number | null {
  const lower = token.toLowerCase();
  return MONTHS.find(([pattern]) => pattern.test(lower))?.[1] ?? null;
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Month and two-digit year of a monthly file title, e.g. "TP_Municipales_2026_nov_25_…". */
export function monthTokenOfTitle(title: string): { month: number; year: number | null } | null {
  const tokens = title.split(/[_\s.-]+/);
  for (let index = 0; index < tokens.length; index++) {
    const month = monthNumber(tokens[index]!);
    if (month === null) continue;
    const next = tokens[index + 1] ?? "";
    let year: number | null = null;
    if (/^\d{2}$/.test(next)) year = 2000 + Number(next);
    if (/^\d{4}$/.test(next)) year = Number(next);
    return { month, year };
  }
  return null;
}

/**
 * Periods of the monthly files of one dataset, by title. A title without a year takes the year of
 * the other files of the same month (the December 2025 personality file was published as
 * "…_déc_personnalités…", beside "…_déc_25_partis…"); a month whose year cannot be read that way
 * gets no period, and the file is skipped.
 */
export function resolveMonthlyPeriods(titles: readonly string[]): Map<string, Period | null> {
  const tokens = titles.map((title) => [title, monthTokenOfTitle(title)] as const);
  const yearByMonth = new Map<number, Set<number>>();
  for (const [, token] of tokens) {
    if (token?.year == null) continue;
    const years = yearByMonth.get(token.month) ?? new Set<number>();
    years.add(token.year);
    yearByMonth.set(token.month, years);
  }
  const periods = new Map<string, Period | null>();
  for (const [title, token] of tokens) {
    if (!token) {
      periods.set(title, null);
      continue;
    }
    const siblings = yearByMonth.get(token.month);
    let year = token.year;
    if (year === null && siblings?.size === 1) year = [...siblings][0]!;
    if (year === null) {
      periods.set(title, null);
      continue;
    }
    periods.set(title, {
      start: isoDate(year, token.month, 1),
      end: isoDate(year, token.month, lastDayOfMonth(year, token.month)),
    });
  }
  return periods;
}

/**
 * Period of a campaign file title: "… 1er au 16 janvier 2022", "… 1er janvier au 13 février 2022",
 * "… 28 mars au 3 avril 2022". Null when the title says nothing readable.
 */
export function parseCampaignPeriod(title: string): Period | null {
  const match =
    /(\d{1,2})(?:er)?\s+(?:(\p{L}+)\s+)?(?:(\d{4})\s+)?au\s+(\d{1,2})(?:er)?\s+(\p{L}+)\s+(\d{4})/u.exec(
      title
    );
  if (!match) return null;
  const [, startDay, startMonthToken, startYearToken, endDay, endMonthToken, endYearToken] = match;
  const endMonth = monthNumber(endMonthToken!);
  if (endMonth === null) return null;
  const startMonth = startMonthToken ? monthNumber(startMonthToken) : endMonth;
  if (startMonth === null) return null;
  const endYear = Number(endYearToken);
  // "28 décembre au 3 janvier 2027": a start month after the end month is in the previous year.
  let startYear = endYear;
  if (startMonth > endMonth) startYear = endYear - 1;
  if (startYearToken) startYear = Number(startYearToken);
  const start = isoDate(startYear, startMonth, Number(startDay));
  const end = isoDate(endYear, endMonth, Number(endDay));
  return start <= end ? { start, end } : null;
}
