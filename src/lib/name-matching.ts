import { db } from "./db";
import { FRENCH_COMMON_WORDS } from "@/data/french-common-words";

// ============================================
// TYPES
// ============================================

export interface PoliticianName {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  normalizedFullName: string;
  normalizedLastName: string;
}

export interface PartyName {
  id: string;
  name: string;
  shortName: string;
  normalizedName: string;
  normalizedShortName: string;
}

// ============================================
// TEXT UTILITIES
// ============================================

/**
 * Normalize a string for matching (lowercase, remove accents)
 */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove accents
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[-–—]/g, " ")
    .trim();
}

/**
 * Extract primary surname from a multi-word last name for double surname matching.
 * Returns null for single-word names or names starting with short particles.
 * "libert albanel" → "libert", "de la fontaine" → null
 */
export function primarySurname(normalizedLastName: string): string | null {
  const parts = normalizedLastName.split(" ");
  const first = parts[0];
  if (!first || parts.length <= 1) return null;
  if (first.length <= 2) return null;
  return first;
}

/**
 * Escape special regex characters
 */
export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ============================================
// EXCLUSION LISTS
// ============================================

/**
 * Additional words to exclude that are not in the French dictionary
 * (proper nouns, geographic terms, etc. that cause false positives).
 * The main exclusion is handled by FRENCH_COMMON_WORDS (30k+ entries).
 */
const ADDITIONAL_EXCLUDED_NAMES = new Set([
  "france", // Proper noun, not in dictionary but common in articles
]);

/**
 * Check if a normalized word is a common French word.
 * Uses a 30k+ word set from OpenSubtitles frequency data × French dictionary.
 */
export function isCommonFrenchWord(normalizedWord: string): boolean {
  return FRENCH_COMMON_WORDS.has(normalizedWord) || ADDITIONAL_EXCLUDED_NAMES.has(normalizedWord);
}

/**
 * Party short names to exclude (too common or ambiguous)
 */
export const EXCLUDED_PARTY_SHORTNAMES = new Set([
  "lr", // Too common in text (e.g., "la République")
  "ps", // Post-scriptum
  "udi", // Too short
  "dvd", // Digital Versatile Disc
  "dvg", // Too short
]);

// ============================================
// INDEX BUILDERS
// ============================================

/**
 * Build a searchable index of politician names
 */
export async function buildPoliticianIndex(): Promise<PoliticianName[]> {
  const politicians = await db.politician.findMany({
    where: { publicationStatus: "PUBLISHED" },
    select: {
      id: true,
      fullName: true,
      firstName: true,
      lastName: true,
    },
  });

  return politicians.map((p) => ({
    id: p.id,
    fullName: p.fullName,
    firstName: p.firstName,
    lastName: p.lastName,
    normalizedFullName: normalizeText(p.fullName),
    normalizedLastName: normalizeText(p.lastName),
  }));
}

/**
 * Build a searchable index of party names
 */
export async function buildPartyIndex(): Promise<PartyName[]> {
  const parties = await db.party.findMany({
    select: {
      id: true,
      name: true,
      shortName: true,
    },
  });

  return parties.map((p) => ({
    id: p.id,
    name: p.name,
    shortName: p.shortName,
    normalizedName: normalizeText(p.name),
    normalizedShortName: normalizeText(p.shortName),
  }));
}

// ============================================
// FIRST NAME SET (false-positive prevention)
// ============================================

/**
 * Build a set of normalized first names from politician data.
 * Used to prevent last-name-only matching when a politician's last name
 * is also a common first name (e.g. "Quentin", "Catherine", "Thierry").
 *
 * Only includes name parts >= 5 characters (matching the LNO length threshold).
 */
export function buildFirstNameSet(politicians: PoliticianName[]): Set<string> {
  const set = new Set<string>();
  for (const p of politicians) {
    for (const part of normalizeText(p.firstName).split(/\s+/)) {
      if (part.length >= 5) {
        set.add(part);
      }
    }
  }
  return set;
}

// ============================================
// MATCHING FUNCTIONS
// ============================================

/**
 * Check if a word at a given position in the original text was part of a
 * hyphenated compound (e.g. "franco-allemand", "Braun-Pivet").
 * We look at the original (non-normalized) text to see if a hyphen preceded or followed the word.
 */
function isPartOfHyphenatedWord(originalText: string, normalizedWord: string): boolean {
  const lowerText = originalText
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  // Match the word with a hyphen immediately before or after
  const hyphenatedRegex = new RegExp(
    `[\\w][-–—]${escapeRegex(normalizedWord)}\\b|\\b${escapeRegex(normalizedWord)}[-–—][\\w]`
  );
  return hyphenatedRegex.test(lowerText);
}

/**
 * Check if a politician's full name was written with hyphens in the original text.
 * In French, "Jean-Michel" (hyphenated) is a compound first name, while
 * "Jean Michel" (no hyphen) is first name + last name. These are different names.
 *
 * After dash normalization both become "jean michel", creating false matches.
 * This function checks the ORIGINAL text for hyphens to distinguish them.
 */
function wasOriginallyHyphenated(originalText: string, normalizedFullName: string): boolean {
  const parts = normalizedFullName.split(/\s+/);
  if (parts.length < 2) return false;

  const lowerOriginal = originalText
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const hyphenPattern = parts.map(escapeRegex).join("[-–—]");
  return new RegExp(`\\b${hyphenPattern}\\b`).test(lowerOriginal);
}

/**
 * Check if a last-name-only match is actually part of another politician's full name.
 * e.g. "Laurent" in "Laurent Wauquiez" is Wauquiez's first name, not Daniel Laurent's last name.
 */
function isPartOfAnotherPoliticianName(
  normalizedText: string,
  normalizedLastName: string,
  candidateId: string,
  allPoliticians: PoliticianName[]
): boolean {
  // Build a set of all full names except the candidate's
  for (const other of allPoliticians) {
    if (other.id === candidateId) continue;
    // Check if this other politician's full name appears in the text AND contains the last name
    if (
      other.normalizedFullName.includes(normalizedLastName) &&
      new RegExp(`\\b${escapeRegex(other.normalizedFullName)}\\b`).test(normalizedText)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * A politician found in a text. `fullNameMatch` is false for a last name alone, which may hold a
 * space ("Le Maire"): a writer stores the flag, a reader never infers it from the name.
 */
export interface NameMention {
  politicianId: string;
  matchedName: string;
  fullNameMatch: boolean;
}

/**
 * Find politicians mentioned in text
 * Returns matches with the name that was found, and whether it was the full name
 *
 * @param options.fullNameOnly  When true, only match on full name (no last-name
 *   fallback). Use for short text like claimant fields where last-name-only
 *   matching causes false positives (e.g. "Olivier Véran" → Philippe Olivier).
 */
export function findMentions(
  text: string,
  politicians: PoliticianName[],
  options?: { fullNameOnly?: boolean }
): NameMention[] {
  const normalizedText = normalizeText(text);
  const matches: NameMention[] = [];
  const seenIds = new Set<string>();
  const fullNameOnly = options?.fullNameOnly ?? false;

  // Build a set of normalized first names from the politician index.
  // When a politician's last name is also a common first name (e.g. "Quentin",
  // "Catherine", "Thierry"), last-name-only matching is disabled because
  // standalone occurrences are overwhelmingly first-name references to
  // non-politicians, not last-name references to the politician.
  const firstNameSet = buildFirstNameSet(politicians);

  // Sort politicians by full name length (longer names first for more specific matches)
  const sortedPoliticians = [...politicians].sort(
    (a, b) => b.normalizedFullName.length - a.normalizedFullName.length
  );

  for (const politician of sortedPoliticians) {
    if (seenIds.has(politician.id)) continue;

    // Try full name first (more specific)
    const fullNameRegex = new RegExp(`\\b${escapeRegex(politician.normalizedFullName)}\\b`);
    if (fullNameRegex.test(normalizedText)) {
      // Guard: compound first names written with hyphens in the original text
      // (e.g. "Jean-Michel") normalize to "jean michel", colliding with politicians
      // whose actual name is "Jean Michel" (firstName + lastName, no hyphen).
      // If the original text had hyphens, it's a different person — skip.
      const wordCount = politician.normalizedFullName.split(/\s+/).length;
      if (wordCount <= 3 && wasOriginallyHyphenated(text, politician.normalizedFullName)) {
        continue;
      }

      matches.push({
        politicianId: politician.id,
        matchedName: politician.fullName,
        fullNameMatch: true,
      });
      seenIds.add(politician.id);
      continue;
    }

    // Try last name only (less specific, but catches more mentions)
    // Skip in fullNameOnly mode to avoid false positives on short text
    if (fullNameOnly) continue;

    // Only match if last name is at least 5 characters (avoid false positives)
    // AND last name is not a common word
    // AND the word is not part of a hyphenated compound in the original text
    // AND the last name is not part of another politician's full name in the text
    if (
      politician.normalizedLastName.length >= 5 &&
      !isCommonFrenchWord(politician.normalizedLastName) &&
      !firstNameSet.has(politician.normalizedLastName)
    ) {
      const lastNameRegex = new RegExp(`\\b${escapeRegex(politician.normalizedLastName)}\\b`);
      if (
        lastNameRegex.test(normalizedText) &&
        !isPartOfHyphenatedWord(text, politician.normalizedLastName) &&
        !isPartOfAnotherPoliticianName(
          normalizedText,
          politician.normalizedLastName,
          politician.id,
          politicians
        )
      ) {
        matches.push({
          politicianId: politician.id,
          matchedName: politician.lastName,
          fullNameMatch: false,
        });
        seenIds.add(politician.id);
      }
    }
  }

  return matches;
}

/**
 * Find parties mentioned in text
 * Returns matches with the name that was found
 */
export function findPartyMentions(
  text: string,
  parties: PartyName[]
): Array<{ partyId: string; matchedName: string }> {
  const normalizedText = normalizeText(text);
  const matches: Array<{ partyId: string; matchedName: string }> = [];
  const seenIds = new Set<string>();

  // Sort parties by full name length (longer names first for more specific matches)
  const sortedParties = [...parties].sort(
    (a, b) => b.normalizedName.length - a.normalizedName.length
  );

  for (const party of sortedParties) {
    if (seenIds.has(party.id)) continue;

    // Try full name first (more specific)
    const fullNameRegex = new RegExp(`\\b${escapeRegex(party.normalizedName)}\\b`);
    if (fullNameRegex.test(normalizedText)) {
      matches.push({
        partyId: party.id,
        matchedName: party.name,
      });
      seenIds.add(party.id);
      continue;
    }

    // Try short name (only if >= 3 characters to avoid false positives)
    // AND not in excluded list
    if (
      party.normalizedShortName.length >= 3 &&
      !EXCLUDED_PARTY_SHORTNAMES.has(party.normalizedShortName)
    ) {
      const shortNameRegex = new RegExp(`\\b${escapeRegex(party.normalizedShortName)}\\b`);
      if (shortNameRegex.test(normalizedText)) {
        matches.push({
          partyId: party.id,
          matchedName: party.shortName,
        });
        seenIds.add(party.id);
      }
    }
  }

  return matches;
}
