/**
 * Which measures cite an amount in euros, as one pure rule applied to every candidacy.
 *
 * The rule reads the published wording and nothing else: an explicit number, in digits or in
 * letters, followed by « euros », « € » or « centimes ». It is a filter on text a human already
 * reviewed, the same kind of answer as a search, and never a label on the measure.
 *
 * What it deliberately does not say. The amount can be a cost, a revenue, a threshold or a wage,
 * and the wording alone does not tell which: nothing here is summed, and no surface may call the
 * result a costing. A vague quantity (« plusieurs milliards d'euros ») or the currency itself
 * (« sortir de l'euro ») names no amount and does not match.
 *
 * `MeasureRevision.precision` is not used: it is unset on a third of the published corpus, very
 * unevenly from one candidacy to the next, so a count built on it would compare our own tagging
 * backlog rather than the programmes.
 */

// A plain number: « 1 700 », « 4,5 », « 150 000 ». Thousands are grouped by a space or a dot, never
// a comma, so that « en 2027, 500 euros » reads 500 and not one number spanning the comma.
const DIGITS = String.raw`(?:\d{1,3}(?:[   .]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)`;

const NUMBER_WORD = String.raw`(?:un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)`;
// « quatre-vingt-dix », « vingt et un », « deux cents ».
const WORDS = String.raw`${NUMBER_WORD}(?:[- ](?:et[- ])?${NUMBER_WORD})*`;

const QUANTITY = String.raw`(?:${DIGITS}|${WORDS})`;
const MULTIPLIER = String.raw`(?:milliards?|millions?|milliers?|mille|Mds?|M|k)`;
const CURRENCY = String.raw`(?:euros?(?![\p{L}])|€)`;
const LINK = String.raw`(?:d['’] ?|de )?`;
const SPACE = String.raw`[   ]?`;

// The lookbehind keeps a match from starting inside a word or a longer number.
const START = String.raw`(?<![\p{L}\p{N}])`;

const EURO_AMOUNT_SOURCE = [
  // « 12 milliards d'euros », « 1 700 euros », « 500 M€ », « un million d'euros ».
  String.raw`${START}${QUANTITY}${SPACE}(?:${MULTIPLIER}${SPACE})?${LINK}${CURRENCY}`,
  // « le milliard d'euros » : the article stands for one.
  String.raw`${START}le (?:milliard|million) d['’] ?euros?(?![\p{L}])`,
  // « 13 centimes ».
  String.raw`${START}${QUANTITY}${SPACE}centimes?(?![\p{L}])`,
].join("|");

function euroAmountPattern(): RegExp {
  // A fresh object per call: a shared global regex carries `lastIndex` from one text to the next.
  return new RegExp(EURO_AMOUNT_SOURCE, "giu");
}

export type AmountSegment = { text: string; isAmount: boolean };

/**
 * The wording cut at each amount, in reading order, so a surface can set the amounts apart
 * without rewriting a word of the reviewed text. Joining the segments gives the text back.
 */
export function splitEuroAmounts(text: string): AmountSegment[] {
  const segments: AmountSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(euroAmountPattern())) {
    if (match.index > cursor) {
      segments.push({ text: text.slice(cursor, match.index), isAmount: false });
    }
    segments.push({ text: match[0], isAmount: true });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), isAmount: false });
  return segments;
}

export function citesEuroAmount(text: string): boolean {
  return euroAmountPattern().test(text);
}

const GROUPED_THOUSANDS = /^\d{1,3}(?:[ \u00A0\u202F.]\d{3})+(?:,\d+)?$/;

const WORD_VALUES: Record<string, number> = {
  un: 1,
  une: 1,
  le: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
  treize: 13,
  quatorze: 14,
  quinze: 15,
  seize: 16,
  vingt: 20,
  trente: 30,
  quarante: 40,
  cinquante: 50,
  soixante: 60,
  cent: 100,
  mille: 1000,
};

// Whole-word matches: an unanchored « M » would read « MILLIERS » as millions. The lone letter
// stays case-sensitive, since « m » is not a written abbreviation of million.
const MULTIPLIER_VALUES: Array<[RegExp, number]> = [
  [/^(?:milliards?|Mds?)$/i, 1e9],
  [/^(?:millions?)$/i, 1e6],
  [/^M$/, 1e6],
  [/^(?:milliers?|mille|k)$/i, 1e3],
];

const AMOUNT_PARTS = new RegExp(
  String.raw`^(${DIGITS}|${WORDS}|le)${SPACE}(${MULTIPLIER})?${SPACE}${LINK}${CURRENCY}$`,
  "iu"
);

/**
/**
 * A number written in French words: « trois mille », « quatre-vingt-dix », « deux cent mille ».
 * Null on any word outside the closed list, so an unexpected turn of phrase is never guessed.
 */
function parseNumberWords(words: string): number | null {
  const tokens = words
    .toLowerCase()
    .split(/[- ]/)
    .filter((token) => token !== "" && token !== "et");
  if (tokens.length === 0) return null;
  let total = 0;
  let current = 0;
  for (const token of tokens) {
    if (token === "mille") {
      total += (current || 1) * 1000;
      current = 0;
    } else if (token === "cent" || token === "cents") {
      current = (current || 1) * 100;
    } else if ((token === "vingt" || token === "vingts") && current % 100 === 4) {
      // « quatre-vingt » is eighty, not twenty-four.
      current += 76;
    } else {
      const value = WORD_VALUES[token === "vingts" ? "vingt" : token];
      if (value === undefined) return null;
      current += value;
    }
  }
  return total + current;
}

/**
 * The value in euros of one amount found by `splitEuroAmounts`, or null when reading it would
 * take a guess: centimes, or a wording outside the rule. Used to prefill a reviewer's form, never
 * shown without a human validation.
 */
export function parseEuroAmount(amount: string): number | null {
  const parts = AMOUNT_PARTS.exec(amount.trim());
  if (parts === null) return null;
  const [, quantity, multiplier] = parts;
  if (quantity === undefined) return null;

  let value: number;
  if (/^\d/.test(quantity)) {
    value = GROUPED_THOUSANDS.test(quantity)
      ? Number(quantity.replace(/[ \u00A0\u202F.]/g, "").replace(",", "."))
      : Number(quantity.replace(",", "."));
  } else {
    const word = parseNumberWords(quantity);
    if (word === null) return null;
    value = word;
  }
  if (!Number.isFinite(value)) return null;

  const factor = multiplier
    ? (MULTIPLIER_VALUES.find(([pattern]) => pattern.test(multiplier))?.[1] ?? null)
    : 1;
  if (factor === null) return null;
  // Rounded to the euro: 4,5 × 1e9 must not come back as 4499999999.999.
  return Math.round(value * factor);
}

export type AmountPeriod = "PAR_AN" | "CUMULE" | "NON_PRECISEE";

const YEARLY = /\b(?:par an|par année|chaque année|annuel(?:le)?s?|annuellement)\b|\/ ?an\b/iu;
// « sur cinq ans », « sur 10 ans », « sur le quinquennat », « sur la durée du mandat ».
const CUMULATED =
  /\bsur (?:\d+|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|quinze|vingt) ans\b|\bsur (?:le|la durée du) (?:quinquennat|mandat)\b|\ben (?:\d+|cinq|dix) ans\b/iu;

/** How far from an amount a duration is still read as its own, after it and before it. */
const PERIOD_WINDOW = 45;
// « Ramener la contribution annuelle de la France au budget de l'Union à 5 milliards d'euros » :
// the noun that carries the duration often sits well before the amount.
const PERIOD_WINDOW_BEFORE = 80;
// After an amount, its own clause ends at a punctuation mark or a coordination.
const CLAUSE_END = /[.;,:]|\b(?:et|puis|ainsi que)\b/iu;
// Before an amount, a comma is allowed: « Sur cinq ans, investir 10 milliards d'euros ».
const CLAUSE_START = /[\s\S]*(?:[.;:]|\b(?:et|puis|ainsi que)\b)/iu;

/**
 * The duration a wording states for an amount, read next to that amount and never inferred. A
 * duration elsewhere in the sentence (« … et publier chaque année un rapport ») belongs to
 * something else. A text that says nothing near the amount, or says both, gets « non précisée » :
 * a reader must not be handed a yearly figure the candidate did not write.
 *
 * `amountIndex` is the position of the amount among those `splitEuroAmounts` isolates. Without
 * it, every amount is read and they must agree.
 */
export function detectAmountPeriod(text: string, amountIndex?: number | null): AmountPeriod {
  const segments = splitEuroAmounts(text);
  let yearly = false;
  let cumulated = false;
  let position = -1;
  segments.forEach((segment, at) => {
    if (!segment.isAmount) return;
    position += 1;
    if (typeof amountIndex === "number" && position !== amountIndex) return;
    const previous = segments[at - 1];
    const next = segments[at + 1];
    // What follows the previous amount, up to the end of its clause, is that amount's own.
    const lead =
      previous && !previous.isAmount && segments[at - 2]?.isAmount
        ? (previous.text.split(CLAUSE_END)[0] ?? "").length
        : 0;
    const before =
      previous && !previous.isAmount
        ? previous.text.slice(lead).replace(CLAUSE_START, "").slice(-PERIOD_WINDOW_BEFORE)
        : "";
    const after =
      next && !next.isAmount ? (next.text.split(CLAUSE_END)[0] ?? "").slice(0, PERIOD_WINDOW) : "";
    const around = `${before} ${after}`;
    yearly ||= YEARLY.test(around);
    cumulated ||= CUMULATED.test(around);
  });
  if (yearly === cumulated) return "NON_PRECISEE";
  return yearly ? "PAR_AN" : "CUMULE";
}

const AMOUNT_FORMAT = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** « 12 Md€ », « 550 M€ », « 150 000 € » : the short form a label shows next to its nature. */
export function formatEuroAmount(euros: number): string {
  if (euros >= 1e9) return `${AMOUNT_FORMAT.format(euros / 1e9)} Md€`;
  if (euros >= 1e6) return `${AMOUNT_FORMAT.format(euros / 1e6)} M€`;
  return `${AMOUNT_FORMAT.format(euros)} €`;
}

/**
 * Coarse substrings for the database read: every text the rule accepts contains one of them, so
 * the query narrows the corpus and `citesEuroAmount` alone decides. Matched case-insensitively.
 */
export const EURO_AMOUNT_PREFILTER_TERMS = ["euro", "€", "centime"] as const;

export const PRESIDENTIAL_DECLARED_AMOUNTS_PATH =
  "/elections/presidentielle-2027/montants-annonces";
