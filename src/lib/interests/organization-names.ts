import { decodeHtmlEntities, normalizeWhitespace, removeTags } from "@/lib/parsing/html-utils";

/**
 * Organisations named by the author of an amendment, in the exposé sommaire.
 *
 * Detection is deterministic and narrow: only the sentence in which the author writes that the
 * amendment itself "a été travaillé avec", "est proposé par", "a été co-construit avec"… an
 * organisation. No model, no guess on a name: what follows the phrase is a candidate, and a
 * candidate publishes nothing until a reviewer accepts it in the dictionary (OrganizationAlias).
 *
 * Measured on 2027-01-01 against the AN exposés in base: "amendement a été travaillé avec" alone
 * accounts for most matches (FNSEA, ESS France, Départements de France…). A phrase about what
 * someone else "a proposé" ("rien n'a été proposé par les gouvernements") does not match, because
 * the subject must be the amendment.
 */

/** Longest candidate name kept, in characters: past it the capture is a clause, not a name. */
export const MAX_CANDIDATE_LENGTH = 120;
/** Longest excerpt stored next to a citation. */
export const MAX_EXCERPT_LENGTH = 300;

const SUBJECT = String.raw`(?:cet|le présent|ce|ce sous-)\s*(?:sous-)?amendement(?:\s+de\s+repli)?`;
const AUX = String.raw`(?:a\s+été|est|a\s+ét[ée])`;
const VERB = String.raw`(?:travaillée?|proposée?|suggérée?|co-?construite?|rédigée?|élaborée?|préparée?|inspirée?|transmise?)`;
const LINK = String.raw`(?:(?:en\s+(?:lien|collaboration|concertation|partenariat)|conjointement)\s+avec|avec\s+le\s+concours\s+d[eu']\s*|avec|par|à\s+la\s+demande\s+d[eu']\s*|sur\s+proposition\s+d[eu']\s*)`;

const CITATION = new RegExp(
  `${SUBJECT}\\s+${AUX}\\s+${VERB}\\s+${LINK}\\s*([^.;:!?\\n]{2,200})`,
  "giu"
);

/** Where a captured name stops: the clause that follows it. */
const NAME_STOP =
  /\s*(?:,\s*(?:qui|dont|afin|pour|lequel|laquelle|lesquels|lesquelles|notamment|et\s+vise|il|elle|ce|cette)\b|\s+(?:afin|qui|dont|visant|vise|et\s+vise|car|lors|dans\s+le\s+cadre|en\s+vue|depuis|selon)\b|\s+pour\s+(?:que\b|qu['’]|[a-zéè]+(?:er|ir|re)\b)).*$/iu;
// "pour" ends the name only before a verb ("pour simplifier"): "Union sociale pour l'habitat" and
// "Fondation pour la nature" keep theirs.

// A generic word ("Association", "Fédération") stripped only when a capital follows, to test that
// the rest still starts like a name. Without the `i` flag: under it, the look-ahead for a capital
// would accept any letter.
const GENERIC_WORDS = [
  "association",
  "fédération",
  "organisation",
  "collectif",
  "syndicat",
  "union",
  "fondation",
  "confédération",
  "conseil",
  "ordre",
  "réseau",
  "mouvement",
]
  .map((w) => `[${w[0]!.toUpperCase()}${w[0]}]${w.slice(1)}`)
  .join("|");
const LEADING_NOISE = new RegExp(
  `^(?:(?:[Ll]es?|[Ll]a|[Ll]['’]|[Dd]es|[Dd]u|[Dd]e\\s+la|[Dd]e\\s+l['’]|[Dd]['’])\\s*)?(?:(?:${GENERIC_WORDS})\\s+(?=[A-ZÉ]))?`,
  "u"
);

/** Candidates that name no identifiable organisation. */
const VAGUE = new Set([
  "la profession",
  "les professionnels",
  "les acteurs",
  "les acteurs du secteur",
  "plusieurs associations",
  "des associations",
  "des acteurs",
  "le gouvernement",
  "les services",
  "les elus",
  "des elus",
]);

export interface CitedOrganizationCandidate {
  /** The name as the author wrote it. */
  label: string;
  /** Lookup key of the dictionary. */
  normalized: string;
  /** The sentence that carries the citation. */
  excerpt: string;
}

/** Lower case, no accent, no leading article, single spaces, typographic apostrophes folded. */
export function normalizeOrganizationName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’`]/g, "'")
    .toLowerCase()
    .replace(/^(?:les?\s+|la\s+|l'\s*|des\s+|du\s+|d'\s*)/, "")
    .replace(/[«»"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Plain text of an exposé sommaire as the AN publishes it (HTML, numeric entities). */
export function exposeToText(html: string): string {
  return normalizeWhitespace(decodeHtmlEntities(removeTags(html, " ")).replace(/\u00a0/g, " "));
}

function cleanCandidate(raw: string): string | null {
  let name = raw.replace(NAME_STOP, "").trim();
  // A trailing acronym in brackets belongs to the name: "Union sociale pour l'habitat (USH)".
  name = name.replace(/\s*[,(]\s*$/, "").trim();
  if (name.length < 2 || name.length > MAX_CANDIDATE_LENGTH) return null;
  // Must start like a name: an article, a capital or a digit. "cette proposition" does not.
  if (!/^(?:les?\s|la\s|l['’]|des\s|du\s|d['’]|[A-ZÉÈÀÂÎÔÛÇ0-9])/u.test(name)) return null;
  const stripped = name.replace(LEADING_NOISE, "");
  if (!/[A-ZÉÈÀÂÎÔÛÇ0-9]/u.test(stripped || name)) return null;
  return name;
}

function sentenceAround(text: string, index: number): string {
  const start = Math.max(text.lastIndexOf(". ", index) + 1, 0);
  const endDot = text.indexOf(". ", index);
  const end = endDot === -1 ? text.length : endDot + 1;
  const sentence = text.slice(start, end).trim();
  return sentence.length > MAX_EXCERPT_LENGTH
    ? `${sentence.slice(0, MAX_EXCERPT_LENGTH - 1).trimEnd()}…`
    : sentence;
}

/**
 * The organisations an exposé says the amendment was worked on with. One candidate per distinct
 * normalized name; an empty list for an exposé that names none, which is the common case.
 */
export function extractCitedOrganizations(exposeHtml: string | null): CitedOrganizationCandidate[] {
  if (!exposeHtml) return [];
  const text = exposeToText(exposeHtml);
  const found = new Map<string, CitedOrganizationCandidate>();
  for (const match of text.matchAll(CITATION)) {
    const label = cleanCandidate(match[1] ?? "");
    if (!label) continue;
    const normalized = normalizeOrganizationName(label);
    if (!normalized || VAGUE.has(normalized) || found.has(normalized)) continue;
    found.set(normalized, { label, normalized, excerpt: sentenceAround(text, match.index ?? 0) });
  }
  return [...found.values()];
}

/**
 * SQL prefilter for the detector: a case-insensitive POSIX pattern on the raw exposé. It must stay
 * a superset of `CITATION`, which runs after the HTML entities are decoded: an accented letter may
 * arrive as itself, as a named entity (&eacute;) or as a numeric one (&#233;, &#x00E9;), and a
 * space as &nbsp;. So it only asks for "amendement" followed, within the same sentence, by one of
 * the verbs, each written from its unaccented letters. Tested against those encodings.
 */
const ANY_LETTER = "(.|&[#a-z0-9]{1,8};)";
export const CITATION_PREFILTER_SQL_PATTERN = `amendement[^.]{0,120}(travaill|propos|sugg|constru|r${ANY_LETTER}dig|${ANY_LETTER}labor|pr${ANY_LETTER}par|inspir|transmis)`;
