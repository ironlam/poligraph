import type { FactCheckRating } from "@/types";

// ============================================
// FACT-CHECKS
// ============================================

export const FACTCHECK_RATING_LABELS: Record<FactCheckRating, string> = {
  TRUE: "Vrai",
  MOSTLY_TRUE: "Plutôt vrai",
  HALF_TRUE: "Partiellement vrai",
  MISLEADING: "Trompeur",
  OUT_OF_CONTEXT: "Hors contexte",
  MOSTLY_FALSE: "Plutôt faux",
  FALSE: "Faux",
  UNVERIFIABLE: "Invérifiable",
};

export const FACTCHECK_RATING_COLORS: Record<FactCheckRating, string> = {
  TRUE: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  MOSTLY_TRUE: "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  HALF_TRUE: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
  MISLEADING: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  OUT_OF_CONTEXT: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  MOSTLY_FALSE: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  FALSE: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  UNVERIFIABLE: "bg-gray-100 text-gray-800 dark:bg-gray-800/40 dark:text-gray-300",
};

export const FACTCHECK_RATING_DESCRIPTIONS: Record<FactCheckRating, string> = {
  TRUE: "L'affirmation est exacte et vérifiable par des sources fiables.",
  MOSTLY_TRUE: "L'affirmation est globalement exacte, avec des nuances mineures.",
  HALF_TRUE: "L'affirmation contient une part de vérité mais omet des éléments importants.",
  MISLEADING: "L'affirmation utilise des faits réels de manière trompeuse.",
  OUT_OF_CONTEXT: "L'affirmation sort des éléments de leur contexte d'origine.",
  MOSTLY_FALSE: "L'affirmation est en grande partie inexacte.",
  FALSE: "L'affirmation est contraire aux faits établis.",
  UNVERIFIABLE: "L'affirmation ne peut être vérifiée par les sources disponibles.",
};

/**
 * Whitelist of francophone fact-checking sources.
 * Non-francophone sources (Snopes, PolitiFact, Full Fact, Indian outlets, etc.)
 * are kept in DB but excluded from display queries.
 *
 * One canonical label per outlet: the spelling variants the Google Fact Check
 * API returns are folded onto these labels by canonicalizeFactCheckSource()
 * before anything is stored or compared.
 */
export const FACTCHECK_ALLOWED_SOURCES = [
  "TF1 Info",
  "AFP Factuel",
  "Franceinfo",
  "20 Minutes",
  "Le Monde",
  "Libération",
  "Le Dauphiné Libéré",
  "Numerama",
  "DE FACTO",
  "Science Feedback",
  "RTBF",
  "Fasocheck",
];

/**
 * Google returns a publisher's name as that publisher spells it in its own
 * ClaimReview markup, and the spelling drifts over time: the same outlet
 * arrives as "Franceinfo" then "franceinfo", "DE FACTO" then "De Facto",
 * "AFP Factuel" then "Factuel AFP". Comparing the raw string against
 * FACTCHECK_ALLOWED_SOURCES sent those reviews to DRAFT and kept them out of
 * every public listing, which is what froze the public fact-check feed on its
 * April 2026 entry while the sync kept importing.
 *
 * Case and accents are folded, so only spellings that differ by more than that
 * need an entry here.
 */
const FACTCHECK_SOURCE_ALIASES: Record<string, string> = {
  // AFP's French desk (factuel.afp.com), whose two words Google returns in
  // either order. Its English desk publishes under "AFP Fact Check" and is
  // deliberately absent: those reviews are in English, and the one moderation
  // decision recorded on a fact-check unpublished exactly such a review.
  "Factuel AFP": "AFP Factuel",
};

/** Case-, accent- and punctuation-insensitive key for one publisher name. */
function factCheckSourceKey(source: string): string {
  return source
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const CANONICAL_FACTCHECK_SOURCES = new Map<string, string>([
  ...FACTCHECK_ALLOWED_SOURCES.map((label) => [factCheckSourceKey(label), label] as const),
  ...Object.entries(FACTCHECK_SOURCE_ALIASES).map(
    ([variant, label]) => [factCheckSourceKey(variant), label] as const
  ),
]);

/**
 * Fold a publisher name onto its canonical label. Unknown publishers are
 * returned as they came (whitespace-tidied only): the allow-list, not this
 * function, decides what is publishable.
 */
export function canonicalizeFactCheckSource(source: string): string {
  const tidied = source.trim().replace(/\s+/g, " ");
  return CANONICAL_FACTCHECK_SOURCES.get(factCheckSourceKey(tidied)) ?? tidied;
}

/**
 * Detect if a fact-check claimant is a specific person (politician)
 * vs a generic source (social media, multiple sources, etc.)
 */
const GENERIC_CLAIMANT_PATTERNS = [
  "réseaux sociaux",
  "sources multiples",
  "sites internet",
  "publications",
  "utilisateurs",
  "internautes",
  "viral",
  "facebook",
  "twitter",
  "tiktok",
  "whatsapp",
  "telegram",
  "youtube",
  "instagram",
  "chaîne de mails",
  "rumeur",
  "blog",
  "forum",
];

export function isDirectPoliticianClaim(claimant: string | null): boolean {
  if (!claimant) return false;
  const lower = claimant.toLowerCase();
  return !GENERIC_CLAIMANT_PATTERNS.some((pattern) => lower.includes(pattern));
}

// Verdict groups for stats aggregation (strict false = only FALSE + MOSTLY_FALSE)
export const VERDICT_GROUPS = {
  vrai: ["TRUE", "MOSTLY_TRUE"] as FactCheckRating[],
  trompeur: ["HALF_TRUE", "MISLEADING", "OUT_OF_CONTEXT"] as FactCheckRating[],
  faux: ["FALSE", "MOSTLY_FALSE"] as FactCheckRating[],
  inverifiable: ["UNVERIFIABLE"] as FactCheckRating[],
} as const;

export const VERDICT_GROUP_LABELS: Record<string, string> = {
  vrai: "Vrai / Plutôt vrai",
  trompeur: "Mitigé",
  faux: "Faux / Plutôt faux",
  inverifiable: "Invérifiable",
};

export const VERDICT_GROUP_COLORS: Record<string, string> = {
  vrai: "#2d6a4f",
  trompeur: "#e9a825",
  faux: "#c1121f",
  inverifiable: "#6b7280",
};
