import { truncateAtWord } from "@/lib/presidentielle/measure-seo";

/**
 * Meta description of a scrutin page, taken from its explanation.
 *
 * The explanation opens with a bold heading, « **De quoi s'agit-il ?** », then the answer. The
 * page used to keep the text up to the first sentence end, which is that heading's question
 * mark: every explained scrutin was described to search engines and on shared links as
 * « De quoi s'agit-il . ». Headings are now skipped and the first real sentence is kept.
 */

const MAX_LENGTH = 160;
/** A line that is only a heading: all bold, a markdown title, or a bare question. */
const HEADING_LINE = /^(?:#{1,6}\s.*|\*\*[^*]+\*\*\s*:?|[^.!?]{0,80}\?)$/;

export function scrutinMetaDescription(citizenImpact: string | null | undefined): string | null {
  if (!citizenImpact) return null;
  const body = citizenImpact
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !HEADING_LINE.test(line))
    // A heading written on the same line as its answer: « **De quoi s'agit-il ?** Les députés… »
    .map((line) => line.replace(/^\*\*[^*]+\*\*\s*:?\s*/, ""))
    .join(" ")
    // Markdown the explanation may carry: « [texte](/lien) », bold and italics.
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!body) return null;

  return truncateAtWord(firstSentence(body), MAX_LENGTH);
}

/** « M. Dupont », « art. 3 », « J.-L. Martin »: a full stop that does not end the sentence. */
const ABBREVIATION = /(?:^|[\s(«-])(?:M|MM|Mme|Mmes|Dr|Pr|Me|art|al|cf|etc|n|p|[A-ZÀ-Ý])$/;

function firstSentence(text: string): string {
  const end = /[.!?](?=\s|$)/g;
  for (let match = end.exec(text); match; match = end.exec(text)) {
    const before = text.slice(0, match.index);
    if (match[0] === "." && ABBREVIATION.test(before)) continue;
    return text.slice(0, match.index + 1);
  }
  return text;
}
