import { extractText } from "@/lib/parsing/html-utils";
import type { AmendmentStatus } from "@/generated/prisma";

/**
 * « Ce que proposait l'amendement »: the AN dispositif and exposé sommaire, turned from raw AN HTML
 * into plain paragraphs. The output is text that React escapes; it never goes back into HTML.
 * The text is shown as published: nothing is corrected, summarised or annotated here.
 */

/** Block boundaries of AN amendment HTML. Inline tags (i, b, sup, span) are simply dropped. */
const BLOCK_END = /<\/(?:p|div|li|tr|h[1-6])\s*>|<br\s*\/?>/gi;
const TABLE_START = /<table\b/i;

export function htmlParagraphs(html: string | null | undefined): string[] {
  if (!html) return [];
  return html
    .split(BLOCK_END)
    .map((chunk) => extractText(chunk))
    .filter((p) => p.length > 0);
}

export interface BoundedText {
  paragraphs: string[];
  /** True when part of the source is not shown (length cap or a table). */
  truncated: boolean;
  /** True when the cut falls on a table, which plain text cannot render faithfully. */
  hasTable: boolean;
}

/** Above this many characters, the dispositif stops at a paragraph and points to the source. */
export const DISPOSITIF_MAX_CHARS = 1500;

/**
 * The dispositif, whole paragraphs only, up to DISPOSITIF_MAX_CHARS. Text after the first table is
 * left out: a table flattened into text reads as a run of numbers without their headings.
 */
export function boundedDispositif(html: string | null | undefined): BoundedText {
  if (!html) return { paragraphs: [], truncated: false, hasTable: false };
  const tableAt = html.search(TABLE_START);
  const hasTable = tableAt !== -1;
  const all = htmlParagraphs(hasTable ? html.slice(0, tableAt) : html);
  const paragraphs: string[] = [];
  let used = 0;
  for (const p of all) {
    if (paragraphs.length > 0 && used + p.length > DISPOSITIF_MAX_CHARS) {
      return { paragraphs, truncated: true, hasTable };
    }
    paragraphs.push(p);
    used += p.length;
  }
  return { paragraphs, truncated: hasTable, hasTable };
}

export const EXPOSE_EXCERPT_CHARS = 420;

const SENTENCE_END = /(?<=[.!?…»])\s+(?=[A-ZÀ-ÖØ-Ý«(])/;

/**
 * Opening of the exposé sommaire: whole sentences up to about EXPOSE_EXCERPT_CHARS. A first
 * sentence longer than that is cut on a word. `truncated` tells the page to mark the cut « […] ».
 */
export function exposeExcerpt(html: string | null | undefined): {
  text: string;
  truncated: boolean;
} | null {
  const paragraphs = htmlParagraphs(html);
  if (paragraphs.length === 0) return null;
  const sentences = paragraphs.flatMap((p) => p.split(SENTENCE_END));
  let text = "";
  for (const s of sentences) {
    const next = text ? `${text} ${s}` : s;
    if (next.length > EXPOSE_EXCERPT_CHARS) {
      if (text) return { text, truncated: true };
      const cut = s.slice(0, EXPOSE_EXCERPT_CHARS);
      const space = cut.lastIndexOf(" ");
      return {
        text: (space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, ""),
        truncated: true,
      };
    }
    text = next;
  }
  return { text, truncated: false };
}

export interface Signatories {
  /** First signatory as the AN writes it, with its qualifier: « M. Cazenave, rapporteur… ». */
  first: string;
  /** Other named signatories. */
  cosignatories: number;
  /** « les membres du groupe X », as the AN writes it, when the amendment is a group's. */
  groupMembers: string | null;
}

const CIVILITY = "(?:M\\.|Mme|MM\\.|Mmes)\\s";
/** A separator only counts before a new person: « rapporteur au nom de la commission des
 * affaires économiques et du plan » must stay whole. */
const SIGNATORY_SPLIT = new RegExp(`\\s*(?:,|\\bet)\\s+(?=${CIVILITY}|les membres du groupe\\b)`);

export function parseSignatories(authorName: string | null | undefined): Signatories | null {
  const raw = authorName?.replace(/\s+/g, " ").trim();
  if (!raw) return null;
  if (/^le gouvernement$/i.test(raw)) {
    return { first: "Le Gouvernement", cosignatories: 0, groupMembers: null };
  }
  const parts = raw.split(SIGNATORY_SPLIT).filter(Boolean);
  const groupIndex = parts.findIndex((p) => /^les membres du groupe\b/i.test(p));
  const groupMembers = groupIndex === -1 ? null : parts[groupIndex]!;
  const people = groupIndex === -1 ? parts : parts.filter((_, i) => i !== groupIndex);
  if (people.length === 0) return null;
  return { first: people[0]!, cosignatories: people.length - 1, groupMembers };
}

/**
 * The AN page of an amendment, from its official uid (« AMANR5L17PO838901BTC3533P0D1N000072 »).
 * The AN redirects the uid to the canonical page, which also covers numbers such as « I-822 » that
 * the texte/numéro form does not resolve. Null for anything that is not an AN uid.
 */
export function anAmendmentUrl(legislature: number, externalId: string): string | null {
  if (!/^AMANR5L\d+[A-Z0-9]+$/.test(externalId)) return null;
  return `https://www.assemblee-nationale.fr/dyn/${legislature}/amendements/${externalId}`;
}

/**
 * Fate of an amendment as recorded. DEPOSE means no fate was recorded, not that the amendment was
 * never examined.
 */
export const AMENDMENT_FATE_LABELS: Record<AmendmentStatus, string> = {
  DEPOSE: "Sans sort enregistré",
  ADOPTE: "Adopté",
  REJETE: "Rejeté",
  RETIRE: "Retiré",
  TOMBE: "Tombé",
};

/** Plural labels for counts: « 8 adoptés », « 138 sans sort enregistré ». */
export const AMENDMENT_FATE_PLURAL: Record<AmendmentStatus, string> = {
  DEPOSE: "sans sort enregistré",
  ADOPTE: "adoptés",
  REJETE: "rejetés",
  RETIRE: "retirés",
  TOMBE: "tombés",
};

/** Display order of the « article en chiffres » bar. */
export const AMENDMENT_FATE_ORDER: AmendmentStatus[] = [
  "ADOPTE",
  "REJETE",
  "TOMBE",
  "RETIRE",
  "DEPOSE",
];

export interface ArticleFateCount {
  status: AmendmentStatus;
  label: string;
  count: number;
}

export function articleFateCounts(rows: { status: AmendmentStatus; count: number }[]): {
  total: number;
  counts: ArticleFateCount[];
  ariaLabel: string;
} {
  const by = new Map(rows.map((r) => [r.status, r.count]));
  const counts = AMENDMENT_FATE_ORDER.map((status) => ({
    status,
    label:
      by.get(status) === 1
        ? AMENDMENT_FATE_LABELS[status].toLowerCase()
        : AMENDMENT_FATE_PLURAL[status],
    count: by.get(status) ?? 0,
  })).filter((c) => c.count > 0);
  const total = counts.reduce((s, c) => s + c.count, 0);
  const ariaLabel = `${total} amendement${total > 1 ? "s" : ""} déposé${total > 1 ? "s" : ""} sur cet article : ${counts
    .map((c) => `${c.count} ${c.label}`)
    .join(", ")}.`;
  return { total, counts, ariaLabel };
}
