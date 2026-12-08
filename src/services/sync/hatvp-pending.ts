import type { DeclarationType } from "@/generated/prisma";
import { HATVP_DOCUMENT_TYPE_MAPPING, type HATVPCSV } from "./types";

/**
 * Declarations the HATVP lists as filed and not yet published, as pure rules.
 *
 * A pending row carries a deposit date and the declarant's page, and no document. It is stored as
 * that and nothing more: never a `Declaration`, never counted as published. The whole set is
 * rewritten on each run, so a row leaves the day its declaration is published (it then becomes a
 * `Declaration`) or the HATVP stops listing it.
 */

export type PlannedPending = {
  politicianId: string;
  type: DeclarationType;
  /** Deposit day, at UTC midnight (stored as a SQL date). */
  depositedAt: Date;
  hatvpUrl: string;
};

export type StoredPending = PlannedPending & { id: string };

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` to a UTC midnight date, null for anything else. */
export function parseDepositDay(value: string | undefined): Date | null {
  const match = ISO_DAY.exec(value?.trim() ?? "");
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The declarant's page on hatvp.fr, the only link a pending row can offer. */
export function hatvpPersonUrl(row: Pick<HATVPCSV, "url_dossier" | "classement">): string {
  if (row.url_dossier) return `https://www.hatvp.fr${row.url_dossier}`;
  return `https://www.hatvp.fr/fiche-nominative/?declarant=${row.classement}`;
}

const dayKey = (date: Date) => date.toISOString().slice(0, 10);

export function pendingKey(entry: Pick<PlannedPending, "politicianId" | "type" | "depositedAt">) {
  return `${entry.politicianId}|${entry.type}|${dayKey(entry.depositedAt)}`;
}

/**
 * One row per type and deposit day: a filing made for two mandates the same day is one filing to
 * the reader. Rows without a deposit date or of a document that is not a declaration are dropped.
 */
export function planPendingDeclarations(
  politicianId: string,
  pending: readonly HATVPCSV[]
): PlannedPending[] {
  const planned = new Map<string, PlannedPending>();
  for (const row of pending) {
    const type = HATVP_DOCUMENT_TYPE_MAPPING[row.type_document] as DeclarationType | undefined;
    const depositedAt = parseDepositDay(row.date_depot);
    if (!type || !depositedAt) continue;
    const entry = { politicianId, type, depositedAt, hatvpUrl: hatvpPersonUrl(row) };
    planned.set(pendingKey(entry), entry);
  }
  return [...planned.values()];
}

/** What a run changes: rows to create, ids to delete, and links that moved. */
export function diffPendingDeclarations(
  stored: readonly StoredPending[],
  wanted: readonly PlannedPending[]
): { create: PlannedPending[]; remove: string[]; relink: Array<{ id: string; hatvpUrl: string }> } {
  const wantedByKey = new Map(wanted.map((entry) => [pendingKey(entry), entry]));
  const storedKeys = new Set<string>();
  const remove: string[] = [];
  const relink: Array<{ id: string; hatvpUrl: string }> = [];
  for (const row of stored) {
    const key = pendingKey(row);
    storedKeys.add(key);
    const match = wantedByKey.get(key);
    if (!match) remove.push(row.id);
    else if (match.hatvpUrl !== row.hatvpUrl) relink.push({ id: row.id, hatvpUrl: match.hatvpUrl });
  }
  const create = [...wantedByKey.entries()]
    .filter(([key]) => !storedKeys.has(key))
    .map(([, entry]) => entry);
  return { create, remove, relink };
}
