import type {
  CampaignCandidateTime,
  CampaignPhase,
  PresidentialSpeakingTime,
  ProfileSpeakingTime,
  SpeakingTimeShare,
  SpeakingTimeSource,
} from "@/types/speaking-time";

/**
 * Figures the pages show, computed from the stored rows. Pure. Nothing here ranks, grades or
 * compares people: sums by month, antenna and programme type, as the Arcom publishes them.
 */

const PROGRAM_TYPE_ORDER = ["JTF", "MAG", "PROG"];

export type MonthlyRelease = { month: string; source: SpeakingTimeSource };
export type MonthlyFigure = {
  month: string;
  service: string;
  programType: string | null;
  seconds: number;
};

/** "2025-12-01" or "2025-12-31" to "2025-12". */
export function monthOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

function sumBy<T>(items: readonly T[], key: (item: T) => string, value: (item: T) => number) {
  const totals = new Map<string, number>();
  for (const item of items) totals.set(key(item), (totals.get(key(item)) ?? 0) + value(item));
  return totals;
}

function longestFirst(totals: Map<string, number>): SpeakingTimeShare[] {
  return [...totals]
    .map(([key, seconds]) => ({ key, seconds }))
    .sort((a, b) => b.seconds - a.seconds || a.key.localeCompare(b.key, "fr"));
}

/**
 * Profile block, or null when the person has no figure in the months shown. `releases` is every
 * monthly file, one per month, oldest first: a month with a file and no figure for this person
 * counts as 0, a month with no file is not shown.
 */
export function buildProfileSpeakingTime(input: {
  label: string;
  releases: readonly MonthlyRelease[];
  figures: readonly MonthlyFigure[];
  monthsShown: number;
  topServices: number;
}): ProfileSpeakingTime | null {
  const window = input.releases.slice(-input.monthsShown);
  const latestRelease = window.at(-1);
  if (!latestRelease) return null;
  const shown = new Set(window.map((release) => release.month));
  const figures = input.figures.filter((figure) => shown.has(figure.month));
  if (figures.length === 0) return null;

  const byMonth = sumBy(
    figures,
    (f) => f.month,
    (f) => f.seconds
  );
  const latest = figures.filter((figure) => figure.month === latestRelease.month);
  const services = longestFirst(
    sumBy(
      latest,
      (f) => f.service,
      (f) => f.seconds
    )
  );
  const top = services.slice(0, input.topServices);
  const rest = services.slice(input.topServices);
  const byType = sumBy(
    latest,
    (f) => f.programType ?? "",
    (f) => f.seconds
  );

  return {
    label: input.label,
    months: window.map((release) => ({
      month: release.month,
      seconds: byMonth.get(release.month) ?? 0,
    })),
    latest: {
      month: latestRelease.month,
      seconds: latest.reduce((total, figure) => total + figure.seconds, 0),
      services: top,
      otherServices: {
        count: rest.length,
        seconds: rest.reduce((total, share) => total + share.seconds, 0),
      },
      programTypes: PROGRAM_TYPE_ORDER.filter((type) => (byType.get(type) ?? 0) > 0).map(
        (type) => ({ key: type, seconds: byType.get(type)! })
      ),
    },
    source: latestRelease.source,
  };
}

export type CampaignRelease = {
  id: string;
  periodStart: string;
  periodEnd: string;
  source: SpeakingTimeSource;
};

export type CampaignFigure = {
  releaseId: string;
  label: string;
  politicianSlug: string | null;
  category: "CANDIDAT" | "SOUTIENS" | "ANTENNE" | "PAROLE";
  seconds: number;
};

/**
 * The Arcom publishes cumulative files: "1er au 16 janvier", then "1er au 30 janvier" for the same
 * period. A period is the set of files sharing a first day; its latest file (last day furthest)
 * is the one shown. Latest period first.
 */
export function pickCampaignReleases(releases: readonly CampaignRelease[]): CampaignRelease[] {
  const byStart = new Map<string, CampaignRelease>();
  for (const release of releases) {
    const current = byStart.get(release.periodStart);
    if (!current || release.periodEnd > current.periodEnd)
      byStart.set(release.periodStart, release);
  }
  return [...byStart.values()].sort((a, b) => b.periodStart.localeCompare(a.periodStart));
}

export function buildCampaignPhases(
  releases: readonly CampaignRelease[],
  figures: readonly CampaignFigure[]
): CampaignPhase[] {
  return pickCampaignReleases(releases).map((release) => {
    const rows = figures.filter((figure) => figure.releaseId === release.id);
    const byLabel = new Map<string, CampaignCandidateTime>();
    for (const row of rows) {
      const entry = byLabel.get(row.label) ?? {
        label: row.label,
        politicianSlug: row.politicianSlug,
        candidateSeconds: 0,
        supportSeconds: 0,
        antennaSeconds: 0,
      };
      if (row.category === "SOUTIENS") entry.supportSeconds += row.seconds;
      else if (row.category === "ANTENNE") entry.antennaSeconds += row.seconds;
      else entry.candidateSeconds += row.seconds;
      byLabel.set(row.label, entry);
    }
    return {
      periodStart: release.periodStart,
      periodEnd: release.periodEnd,
      source: release.source,
      hasAntenna: rows.some((row) => row.category === "ANTENNE"),
      candidates: [...byLabel.values()].sort((a, b) => compareBySurname(a.label, b.label)),
    };
  });
}

/**
 * Sort key of a published name: the surname first. The Arcom writes the surname in capitals,
 * before the first name in the monthly files ("LE PEN Marine") and after it in the campaign files
 * ("Jean DUPONT"): the words in capitals come first either way.
 */
export function surnameSortKey(label: string): string {
  const words = label.trim().split(/\s+/);
  const isSurname = (word: string) => /\p{Lu}{2}/u.test(word) && word === word.toUpperCase();
  const surname = words.filter(isSurname);
  const rest = words.filter((word) => !isSurname(word));
  return [...surname, ...rest].join(" ");
}

/** Alphabetical by surname, accents aside, as the pages list people. */
export function compareBySurname(a: string, b: string): number {
  return surnameSortKey(a).localeCompare(surnameSortKey(b), "fr", { sensitivity: "base" });
}

/** 45 → "45 s", 600 → "10 min", 8040 → "2 h 14". */
export function formatSpeakingDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${String(minutes % 60).padStart(2, "0")}`;
}

const MONTH_NAMES = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/** "2025-12" → "décembre 2025". */
export function formatMonth(month: string): string {
  const [year, number] = month.split("-");
  return `${MONTH_NAMES[Number(number) - 1] ?? number} ${year}`;
}

const SHORT_MONTH_NAMES = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

/** "2025-12" → "déc. 2025", for the curve axis. */
export function formatShortMonth(month: string): string {
  const [year, number] = month.split("-");
  return `${SHORT_MONTH_NAMES[Number(number) - 1] ?? number} ${year}`;
}

/** "2027-01-04" → "4 janvier 2027". */
export function formatIsoDay(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  const dayNumber = Number(day);
  return `${dayNumber === 1 ? "1er" : dayNumber} ${MONTH_NAMES[Number(month) - 1]} ${year}`;
}

/** Whether the presidential page has figures to show: the page's robots rule and the sitemap's. */
export function hasPresidentialSpeakingTime(data: PresidentialSpeakingTime | null): boolean {
  if (data === null) return false;
  return data.phases.length > 0 || (data.monthly?.candidates.length ?? 0) > 0;
}
