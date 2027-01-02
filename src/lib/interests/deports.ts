import { createHash } from "node:crypto";
import * as cheerio from "cheerio";

/**
 * Registers of déports of the two chambers, parsed into one shape.
 *
 * The reason a parliamentarian gives for a déport is never returned: both registers print it
 * (AN: free text under the entry, Sénat: "Observations éventuelles"), and it often names a spouse,
 * a parent and their job. What Poligraph shows is the fact: who, when, on what, and the register.
 */

export interface ParsedDeport {
  chamber: "AN" | "SENAT";
  /** Name as printed, civility removed. */
  declaredName: string;
  /** Sénat only: the department printed in brackets after the name. */
  constituency: string | null;
  declaredOn: Date;
  target: string;
  scope: string | null;
  reading: string | null;
  instance: string | null;
  sourceUrl: string;
}

export const AN_DEPORTS_URL = "https://www.assemblee-nationale.fr/dyn/deports";
export const SENAT_DEPORTS_PAGE_URL = "https://data.senat.fr/registre-des-deports/";
export const SENAT_DEPORTS_XLSX_URL =
  "https://www.senat.fr/fileadmin/user_upload/sgp-registre_deports/Registre_des_deports.xlsx";

const MONTHS: Record<string, number> = {
  janvier: 1,
  fevrier: 2,
  mars: 3,
  avril: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  aout: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
};

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function clean(text: string | null | undefined): string {
  return (text ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function utcDate(year: number, month: number, day: number): Date | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 ? date : null;
}

/** "30 janvier 2026", "1er février 2025", "16/11/2020", or an Excel serial day ("45000"). */
export function parseFrenchDate(value: string): Date | null {
  const text = clean(value);
  const numeric = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (numeric) return utcDate(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) return utcDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  if (/^\d{5}(?:\.\d+)?$/.test(text)) {
    // Excel counts days from 1899-12-30 (its 1900 leap-year bug included).
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(text)) * 86_400_000);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const spelled = /^(\d{1,2})(?:er)?\s+([a-zéû]+)\s+(\d{4})$/i.exec(text);
  if (spelled) {
    const month = MONTHS[fold(spelled[2]!)];
    return month ? utcDate(Number(spelled[3]), month, Number(spelled[1])) : null;
  }
  return null;
}

/** "Mme Sophie Primas", "M. Fabien GAY" → the name without civility. */
export function stripCivility(name: string): string {
  return clean(name).replace(/^(?:M\.|Mme|Mlle|Monsieur|Madame)\s+/i, "");
}

/** Stable across runs: the same register line always gives the same key. */
export function deportSourceKey(
  d: Pick<ParsedDeport, "chamber" | "declaredName" | "declaredOn" | "target">
): string {
  return createHash("sha1")
    .update(
      [
        d.chamber,
        fold(d.declaredName),
        d.declaredOn.toISOString().slice(0, 10),
        fold(clean(d.target)),
      ].join("|")
    )
    .digest("hex");
}

/**
 * Rows of the Sénat register (first sheet of Registre_des_deports.xlsx, read as text). Columns as
 * published on 2026-12-15: name and department, proceedings concerned, duration, observations,
 * date of the declaration. Header rows and empty rows are skipped. Neither the observations nor
 * the duration column is read: both can name a relative ("jusqu'à la fin de l'intérim de M. X").
 */
export function parseSenatDeportRows(
  rows: ReadonlyArray<ReadonlyArray<string | null>>
): ParsedDeport[] {
  const out: ParsedDeport[] = [];
  for (const row of rows) {
    const who = row[0] ?? "";
    if (!/^\s*(?:M\.|Mme)\s/i.test(who)) continue;
    const declaredOn = parseFrenchDate(row[4] ?? "");
    const target = clean(row[1]);
    if (!declaredOn || !target) continue;
    const bracket = /\(([^)]+)\)\s*$/.exec(who.replace(/\s+/g, " ").trim());
    const namePart = who.replace(/\([^)]*\)\s*$/, "");
    out.push({
      chamber: "SENAT",
      declaredName: stripCivility(namePart),
      constituency: bracket ? clean(bracket[1]) : null,
      declaredOn,
      target,
      scope: null,
      reading: null,
      instance: null,
      sourceUrl: SENAT_DEPORTS_PAGE_URL,
    });
  }
  return out;
}

const AN_LABELS = ["Date", "Cible", "Portée", "Lecture", "Instance"] as const;

function field(text: string, label: (typeof AN_LABELS)[number]): string | null {
  const others = AN_LABELS.filter((l) => l !== label).join("|");
  const match = new RegExp(
    `${label}\\s*:\\s*(.+?)(?=\\s*(?:${others})\\s*:|\\s*-{3,}|$)`,
    "su"
  ).exec(text);
  return match ? clean(match[1]) || null : null;
}

/**
 * Entries of the AN index of déports (assemblee-nationale.fr/dyn/deports). Each entry prints a
 * name, then labelled fields (Date, Cible, Portée, Lecture, Instance), then the reason in free
 * text and a "Voir le déport" link. The parser reads the labelled fields only and stops the
 * Instance value at the end of its line, so the reason that follows is never captured.
 */
export function parseAnDeportsHtml(html: string, baseUrl = AN_DEPORTS_URL): ParsedDeport[] {
  const $ = cheerio.load(html);
  const out: ParsedDeport[] = [];
  $("li").each((_, el) => {
    const item = $(el);
    if (item.find("li").length > 0) return;
    // Block boundaries become line breaks so a value never runs into the next paragraph.
    item.find("br").replaceWith("\n");
    item.find("p, div, span, hr, h2, h3, h4, a").each((__, child) => {
      $(child).append("\n");
    });
    const text = item.text().replace(/\u00a0/g, " ");
    if (!/Cible\s*:/.test(text) || !/Date\s*:/.test(text)) return;
    const name = stripCivility(
      text
        .split(/Date\s*:/)[0]!
        .split("\n")
        .map(clean)
        .filter(Boolean)
        .pop() ?? ""
    );
    const lines = text.split("\n").map(clean).filter(Boolean);
    const joined = lines.join(" \n ");
    const dateText = field(joined.replace(/ \n /g, " "), "Date");
    const declaredOn = dateText ? parseFrenchDate(dateText.split(/\s+(?=Cible)/)[0]!) : null;
    const target = field(joined.replace(/ \n /g, " "), "Cible");
    const instanceLine = lines.find((l) => /^Instance\s*:/.test(l)) ?? null;
    const instance = instanceLine ? clean(instanceLine.replace(/^Instance\s*:/, "")) || null : null;
    const scopeLine = lines.find((l) => /^Portée\s*:/.test(l));
    const readingLine = lines.find((l) => /^Lecture\s*:/.test(l));
    const href = item
      .find("a[href]")
      .filter((__, a) => /deport/i.test($(a).attr("href") ?? ""))
      .first()
      .attr("href");
    if (!name || !declaredOn || !target) return;
    out.push({
      chamber: "AN",
      declaredName: name,
      constituency: null,
      declaredOn,
      target: target.replace(/\s*(?:Portée|Lecture|Instance)\s*:[\s\S]*$/, "").trim(),
      scope: scopeLine ? clean(scopeLine.replace(/^Portée\s*:/, "")) || null : null,
      reading: readingLine ? clean(readingLine.replace(/^Lecture\s*:/, "")) || null : null,
      instance,
      sourceUrl: href ? new URL(href, baseUrl).toString() : baseUrl,
    });
  });
  return out;
}
