/**
 * The official title of a scrutin, reformatted for the H1 when no approved explanatory title
 * exists. Form only, never content: the words of the chamber stay, in their order.
 *
 * - « l' » or « le » is dropped before « amendement » and « sous-amendement » only;
 * - the civilities « Mme », « M. » and their plurals are dropped;
 * - HTML entities left in Sénat titles (« &laquo; ») are decoded;
 * - a final mention in brackets (« première lecture ») becomes a separate pill;
 * - the final full stop goes, the first letter is capitalised.
 *
 * `<title>`, metadata and URL keep the official title: this is for the visible heading only.
 */

import { decodeHtmlEntities } from "@/lib/parsing/html-utils";

export interface ReadableTitle {
  title: string;
  /** « Première lecture », « Lecture définitive »…, shown as a pill. */
  mention: string | null;
}

const LEADING_ARTICLE = /^(?:l['’]|le\s+)(?=(?:sous-)?amendements?\b)/i;
const CIVILITY = /\b(?:Mmes|Mme|MM\.|M\.)\s+/g;
/** A closing bracket with words in it, not a number reference such as « (n° 1234) ». */
const FINAL_MENTION = /\s*\((?!\s*n[°o]\s*\d|\s*\d)([^()]+)\)\s*\.?\s*$/i;

/** Only procedural mentions become a pill; an acronym such as « (GEMAPI) » stays in the title. */
const PROCEDURAL = /lecture|paritaire|délibération|constitution|règlement/i;

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function readableOfficialTitle(official: string): ReadableTitle {
  let title = decodeHtmlEntities(
    // The shared decoder has no guillemets; Sénat titles carry them.
    official.replace(/&laquo;/g, "«").replace(/&raquo;/g, "»")
  )
    .replace(/\s+/g, " ")
    .trim();
  let mention: string | null = null;

  const final = FINAL_MENTION.exec(title);
  if (final && PROCEDURAL.test(final[1]!)) {
    mention = upperFirst(final[1]!.trim());
    title = title.slice(0, final.index);
  }

  title = title
    .replace(LEADING_ARTICLE, "")
    .replace(CIVILITY, "")
    .replace(/\s*\.\s*$/, "")
    .trim();

  return { title: upperFirst(title), mention };
}
