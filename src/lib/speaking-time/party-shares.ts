import {
  SPEAKING_TIME_EXECUTIVE_AFFILIATIONS,
  SPEAKING_TIME_EXECUTIVE_PATTERN,
  SPEAKING_TIME_NIGHT_RULE,
  SPEAKING_TIME_PARTY_LINK_OVERRIDES,
  SPEAKING_TIME_PRESIDENT_OUTSIDE_DEBATE_AFFILIATION,
} from "@/config/speaking-time";
import type { PartySpeakingShare, PartySpeakingTime } from "@/types/speaking-time";
import { formatSpeakingDuration } from "./aggregate";
import { speakingTimePersonKey } from "./parse";

/**
 * Party view of the monthly files. Pure. Sums the published figures by affiliation as the Arcom
 * writes it, with the executive apart as in its own party file (« Total Pouvoir exécutif »). These
 * are raw shares of the recorded time, all antennas together: not the Arcom's assessment, which
 * it makes antenna by antenna.
 */

const EXECUTIVE = new Set(SPEAKING_TIME_EXECUTIVE_AFFILIATIONS);

/** Whether an affiliation belongs to the executive: listed, or worded like a member of it. */
export function isExecutiveAffiliation(affiliation: string | null): boolean {
  if (affiliation === null) return false;
  if (affiliation === SPEAKING_TIME_PRESIDENT_OUTSIDE_DEBATE_AFFILIATION) return false;
  return EXECUTIVE.has(affiliation) || SPEAKING_TIME_EXECUTIVE_PATTERN.test(affiliation);
}

function shiftMonth(month: string, delta: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/**
 * The months of the last `count` calendar months up to the latest one ("YYYY-MM", any order in,
 * ascending out). A gap shortens the list, it never reaches further back.
 */
export function lastCalendarMonths(months: readonly string[], count: number): string[] {
  const sorted = [...new Set(months)].sort();
  const last = sorted.at(-1);
  if (last === undefined) return [];
  const first = shiftMonth(last, -(count - 1));
  return sorted.filter((month) => month >= first);
}

/** A share at or above the threshold once shown with one decimal, so « 1,0 % » is never folded. */
function reachesThreshold(share: number, minShare: number): boolean {
  return Math.round(share * 1000) >= Math.round(minShare * 1000);
}

export type AffiliationTotal = { affiliation: string | null; seconds: number };
export type PublicParty = { slug: string; name: string };

/**
 * Party page of an affiliation: the reviewed override, else the one public party whose
 * normalised name is the same. Two parties with that name leave it unlinked.
 */
export function resolvePartySlug(
  affiliation: string | null,
  parties: readonly PublicParty[]
): string | null {
  if (affiliation === null) return null;
  const key = speakingTimePersonKey(affiliation);
  const override = SPEAKING_TIME_PARTY_LINK_OVERRIDES[key];
  if (override !== undefined) {
    return parties.some((party) => party.slug === override) ? override : null;
  }
  const matches = parties.filter((party) => speakingTimePersonKey(party.name) === key);
  return matches.length === 1 ? matches[0]!.slug : null;
}

export function buildPartySpeakingTime(input: {
  totals: readonly AffiliationTotal[];
  parties: readonly PublicParty[];
  months: readonly string[];
  sources: PartySpeakingTime["sources"];
  minShare: number;
}): PartySpeakingTime | null {
  const months = [...input.months].sort();
  const firstMonth = months[0];
  const lastMonth = months.at(-1);
  if (firstMonth === undefined || lastMonth === undefined) return null;

  let executiveSeconds = 0;
  let outsideSeconds = 0;
  const executiveLabels = new Set<string>();
  const byAffiliation = new Map<string | null, number>();
  for (const { affiliation, seconds } of input.totals) {
    if (seconds <= 0) continue;
    if (affiliation === SPEAKING_TIME_PRESIDENT_OUTSIDE_DEBATE_AFFILIATION) {
      outsideSeconds += seconds;
    } else if (isExecutiveAffiliation(affiliation)) {
      executiveSeconds += seconds;
      executiveLabels.add(affiliation!);
    } else {
      byAffiliation.set(affiliation, (byAffiliation.get(affiliation) ?? 0) + seconds);
    }
  }
  let affiliationSeconds = 0;
  for (const seconds of byAffiliation.values()) affiliationSeconds += seconds;
  const countedSeconds = executiveSeconds + affiliationSeconds;
  if (countedSeconds === 0) return null;

  const shares: PartySpeakingShare[] = [...byAffiliation]
    .map(([label, seconds]) => ({
      label,
      seconds,
      share: seconds / countedSeconds,
      partySlug: resolvePartySlug(label, input.parties),
    }))
    .sort((a, b) => b.seconds - a.seconds || (a.label ?? "").localeCompare(b.label ?? "", "fr"));

  return {
    firstMonth,
    lastMonth,
    monthCount: months.length,
    countedSeconds,
    executive: {
      seconds: executiveSeconds,
      share: executiveSeconds / countedSeconds,
      // Listed ones first, in their order, then any other wording met in the files.
      labels: [
        ...SPEAKING_TIME_EXECUTIVE_AFFILIATIONS.filter((label) => executiveLabels.has(label)),
        ...[...executiveLabels].filter((label) => !EXECUTIVE.has(label)).sort(),
      ],
    },
    presidentOutsideDebateSeconds: outsideSeconds,
    listed: shares.filter((share) => reachesThreshold(share.share, input.minShare)),
    others: shares.filter((share) => !reachesThreshold(share.share, input.minShare)),
    spansNightRule:
      firstMonth < SPEAKING_TIME_NIGHT_RULE.fromMonth &&
      SPEAKING_TIME_NIGHT_RULE.fromMonth <= lastMonth,
    sources: input.sources,
  };
}

/** 0.1316 → "13,2 %". */
export function formatShare(share: number): string {
  return `${(share * 100).toLocaleString("fr-FR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}\u00a0%`;
}

/** Long durations in whole hours ("645 h", "1 366 h"), shorter ones as on the profiles. */
export function formatLongDuration(seconds: number): string {
  if (seconds < 10 * 3600) return formatSpeakingDuration(seconds);
  return `${Math.round(seconds / 3600).toLocaleString("fr-FR")}\u00a0h`;
}

const MONTH_WORDS = [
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

function monthWord(month: string): string {
  return MONTH_WORDS[Number(month.slice(5, 7)) - 1] ?? month;
}

/** "de" before a month, elided before a vowel (« d'avril », « d'août », « d'octobre »). */
function from(word: string): string {
  return /^[aeiouéèâêîôû]/i.test(word) ? `d'${word}` : `de ${word}`;
}

/**
 * Period of the view, for titles and sentences: « de janvier à décembre 2025 », « d'avril 2025 à
 * mars 2026 », « en décembre 2025 » for a single month.
 */
export function formatMonthRange(firstMonth: string, lastMonth: string): string {
  const firstYear = firstMonth.slice(0, 4);
  const lastYear = lastMonth.slice(0, 4);
  if (firstMonth === lastMonth) return `en ${monthWord(lastMonth)} ${lastYear}`;
  if (firstYear === lastYear)
    return `${from(monthWord(firstMonth))} à ${monthWord(lastMonth)} ${lastYear}`;
  return `${from(monthWord(firstMonth))} ${firstYear} à ${monthWord(lastMonth)} ${lastYear}`;
}
