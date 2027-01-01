import { db } from "@/lib/db";
import { readXlsxSheet } from "@/lib/parsing/xlsx";
import { fetchAnDeportsHtml, fetchSenatDeportsXlsx } from "@/lib/api/interests-sources";
import {
  deportSourceKey,
  parseAnDeportsHtml,
  parseSenatDeportRows,
  type ParsedDeport,
} from "@/lib/interests/deports";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";

/**
 * Imports the registers of déports of the two chambers.
 *
 * A register line is tied to a profile only when exactly one member of that chamber, in office on
 * the day of the déport, carries the printed name. Otherwise the line is kept unmatched
 * (`politicianId` null) and shown nowhere: a déport is never put on the wrong person.
 *
 * Nothing is deleted. A line gone from the register is dated (`goneAt`) and leaves the profile.
 * A register that answers with no line at all while lines are stored is treated as a failure of
 * the source, not as a mass removal: that chamber is skipped.
 */

export interface DeportChamberReport {
  chamber: "AN" | "SENAT";
  read: number;
  matched: number;
  unmatched: string[];
  created: number;
  updated: number;
  gone: number;
  skipped?: string;
}

export interface SyncDeportsResult {
  chambers: DeportChamberReport[];
  changedPoliticianIds: string[];
}

type Member = { politicianId: string; fullName: string; start: Date; end: Date | null };

export function foldName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-'’.]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The one member carrying this name and in office that day, or null. */
export function matchMember(
  members: readonly Member[],
  declaredName: string,
  on: Date
): string | null {
  const key = foldName(declaredName);
  const ids = new Set(
    members
      .filter((m) => foldName(m.fullName) === key)
      .filter((m) => m.start <= on && (m.end === null || m.end >= on))
      .map((m) => m.politicianId)
  );
  return ids.size === 1 ? [...ids][0]! : null;
}

async function loadMembers(chamber: "AN" | "SENAT"): Promise<Member[]> {
  // Bounded by the size of the two chambers since 2019 (a few thousand mandates).
  const mandates = await db.mandate.findMany({
    where: { type: chamber === "AN" ? "DEPUTE" : "SENATEUR" },
    select: {
      startDate: true,
      endDate: true,
      politician: { select: { id: true, fullName: true } },
    },
  });
  return mandates.map((m) => ({
    politicianId: m.politician.id,
    fullName: m.politician.fullName,
    start: m.startDate,
    end: m.endDate,
  }));
}

async function syncChamber(
  chamber: "AN" | "SENAT",
  parsed: ParsedDeport[],
  dryRun: boolean,
  changed: Set<string>
): Promise<DeportChamberReport> {
  const report: DeportChamberReport = {
    chamber,
    read: parsed.length,
    matched: 0,
    unmatched: [],
    created: 0,
    updated: 0,
    gone: 0,
  };
  const stored = await db.parliamentaryDeport.findMany({ where: { chamber } });
  if (parsed.length === 0 && stored.some((d) => d.goneAt === null)) {
    report.skipped = "registre vide alors que des déports sont enregistrés";
    return report;
  }
  const members = await loadMembers(chamber);
  const byKey = new Map(stored.map((d) => [d.sourceKey, d]));
  const seen = new Set<string>();

  for (const d of parsed) {
    const sourceKey = deportSourceKey(d);
    if (seen.has(sourceKey)) continue;
    seen.add(sourceKey);
    const politicianId = matchMember(members, d.declaredName, d.declaredOn);
    if (politicianId) report.matched++;
    else report.unmatched.push(`${d.declaredName} (${d.declaredOn.toISOString().slice(0, 10)})`);
    const data = {
      chamber,
      politicianId,
      declaredName: d.declaredName,
      declaredOn: d.declaredOn,
      target: d.target,
      scope: d.scope,
      reading: d.reading,
      instance: d.instance,
      sourceUrl: d.sourceUrl,
      goneAt: null,
    };
    const prev = byKey.get(sourceKey);
    if (!prev) {
      report.created++;
      if (politicianId) changed.add(politicianId);
      if (!dryRun) await db.parliamentaryDeport.create({ data: { sourceKey, ...data } });
      continue;
    }
    const differs =
      prev.politicianId !== politicianId ||
      prev.scope !== d.scope ||
      prev.reading !== d.reading ||
      prev.instance !== d.instance ||
      prev.sourceUrl !== d.sourceUrl ||
      prev.target !== d.target ||
      prev.goneAt !== null;
    if (!differs) continue;
    report.updated++;
    if (prev.politicianId) changed.add(prev.politicianId);
    if (politicianId) changed.add(politicianId);
    if (!dryRun) await db.parliamentaryDeport.update({ where: { id: prev.id }, data });
  }

  const now = new Date();
  for (const prev of stored) {
    if (seen.has(prev.sourceKey) || prev.goneAt !== null) continue;
    report.gone++;
    if (prev.politicianId) changed.add(prev.politicianId);
    if (!dryRun)
      await db.parliamentaryDeport.update({ where: { id: prev.id }, data: { goneAt: now } });
  }
  return report;
}

export async function syncDeports({ dryRun = false } = {}): Promise<SyncDeportsResult> {
  const changed = new Set<string>();
  const chambers: DeportChamberReport[] = [];

  const sources: Array<["AN" | "SENAT", () => Promise<ParsedDeport[]>]> = [
    ["AN", async () => parseAnDeportsHtml(await fetchAnDeportsHtml())],
    ["SENAT", async () => parseSenatDeportRows(readXlsxSheet(await fetchSenatDeportsXlsx()))],
  ];
  for (const [chamber, read] of sources) {
    let parsed: ParsedDeport[];
    try {
      parsed = await read();
    } catch (error) {
      // One chamber down (the AN portal goes into maintenance) does not stop the other.
      chambers.push({
        chamber,
        read: 0,
        matched: 0,
        unmatched: [],
        created: 0,
        updated: 0,
        gone: 0,
        skipped: error instanceof Error ? error.message : String(error),
      });
      continue;
    }
    chambers.push(await syncChamber(chamber, parsed, dryRun, changed));
  }

  const changedPoliticianIds = [...changed];
  if (!dryRun && changedPoliticianIds.length > 0) {
    await requestProfileRefresh({ politicianIds: changedPoliticianIds }, "sync:deports");
  }
  return { chambers, changedPoliticianIds };
}
