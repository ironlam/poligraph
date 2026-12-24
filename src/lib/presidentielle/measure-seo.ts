export function truncateAtWord(text: string, maxLength: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  const cut = normalized.slice(0, maxLength - 1);
  const boundary = cut.lastIndexOf(" ");
  return `${cut.slice(0, boundary > maxLength / 2 ? boundary : cut.length).trim()}…`;
}

/** Site suffix added by the root layout's title template ("%s | Poligraph"). */
const SITE_TITLE_SUFFIX = " | Poligraph";
/** Results pages cut a title past roughly 60 to 65 characters. */
export const MEASURE_TITLE_MAX_LENGTH = 65;
/** Below this, the measure would no longer say anything: a long name then wins over the budget. */
const MIN_MEASURE_TEXT_LENGTH = 30;

/**
 * Title of a measure page, without the site suffix: "<candidate> : <measure>". The measure text is
 * cut at a word so that the whole title, suffix included, fits in MEASURE_TITLE_MAX_LENGTH. The
 * former " | Présidentielle 2027" segment is gone (#1573): it pushed titles past 100 characters,
 * and the breadcrumb and the description already name the election.
 */
export function buildMeasureSeoTitle(candidateName: string, text: string): string {
  const prefix = `${candidateName} : `;
  const budget = MEASURE_TITLE_MAX_LENGTH - SITE_TITLE_SUFFIX.length - prefix.length;
  return `${prefix}${truncateAtWord(text, Math.max(budget, MIN_MEASURE_TEXT_LENGTH))}`;
}

export function buildMeasureSeoDescription(input: {
  candidateName: string;
  themeLabel: string;
  text: string;
  details: string | null;
}): string {
  const subject = input.details?.trim() || input.text;
  return truncateAtWord(
    `Présidentielle 2027 : mesure de ${input.candidateName} sur ${input.themeLabel}. ${subject} Sources et votes parlementaires liés.`,
    160
  );
}
