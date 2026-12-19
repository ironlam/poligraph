import type { ThemeCategory } from "@/types";

// ============================================
// THEME CATEGORIES (legislative dossiers & scrutins)
// ============================================

export const THEME_CATEGORY_LABELS: Record<ThemeCategory, string> = {
  ECONOMIE_BUDGET: "Économie et budget",
  SOCIAL_TRAVAIL: "Questions sociales et travail",
  EMPLOI_TRAVAIL: "Emploi et travail",
  RETRAITES: "Retraites",
  SOLIDARITES_PROTECTION_SOCIALE: "Solidarités et protection sociale",
  SOCIETE_DROITS_LIBERTES: "Société, droits et libertés",
  SECURITE_JUSTICE: "Sécurité et justice",
  ENVIRONNEMENT_ENERGIE: "Environnement et énergie",
  SANTE: "Santé",
  EDUCATION_CULTURE: "Éducation et culture",
  EDUCATION_RECHERCHE: "Éducation et recherche",
  CULTURE: "Culture",
  SPORT_JEUNESSE: "Sport, jeunesse et vie associative",
  INSTITUTIONS: "Institutions",
  AFFAIRES_ETRANGERES_DEFENSE: "Affaires étrangères et défense",
  NUMERIQUE_TECH: "Numérique et technologies",
  IMMIGRATION: "Immigration",
  AGRICULTURE_ALIMENTATION: "Agriculture et alimentation",
  LOGEMENT_URBANISME: "Logement et urbanisme",
  TRANSPORTS: "Transports",
};

export const THEME_CATEGORY_COLORS: Record<ThemeCategory, string> = {
  ECONOMIE_BUDGET:
    "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-700",
  SOCIAL_TRAVAIL:
    "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-900/40 dark:text-violet-300 dark:border-violet-700",
  EMPLOI_TRAVAIL:
    "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-900/40 dark:text-violet-300 dark:border-violet-700",
  RETRAITES:
    "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300 dark:bg-fuchsia-900/40 dark:text-fuchsia-300 dark:border-fuchsia-700",
  SOLIDARITES_PROTECTION_SOCIALE:
    "bg-pink-100 text-pink-800 border-pink-300 dark:bg-pink-900/40 dark:text-pink-300 dark:border-pink-700",
  SOCIETE_DROITS_LIBERTES:
    "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700",
  SECURITE_JUSTICE:
    "bg-red-100 text-red-800 border-red-300 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700",
  ENVIRONNEMENT_ENERGIE:
    "bg-green-100 text-green-800 border-green-300 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700",
  SANTE:
    "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-900/40 dark:text-rose-300 dark:border-rose-700",
  EDUCATION_RECHERCHE:
    "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-900/40 dark:text-indigo-300 dark:border-indigo-700",
  CULTURE:
    "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-700",
  SPORT_JEUNESSE:
    "bg-yellow-100 text-yellow-800 border-yellow-300 dark:bg-yellow-900/40 dark:text-yellow-300 dark:border-yellow-700",
  EDUCATION_CULTURE:
    "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-900/40 dark:text-indigo-300 dark:border-indigo-700",
  INSTITUTIONS:
    "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-700",
  AFFAIRES_ETRANGERES_DEFENSE:
    "bg-cyan-100 text-cyan-800 border-cyan-300 dark:bg-cyan-900/40 dark:text-cyan-300 dark:border-cyan-700",
  NUMERIQUE_TECH:
    "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-900/40 dark:text-sky-300 dark:border-sky-700",
  IMMIGRATION:
    "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-700",
  AGRICULTURE_ALIMENTATION:
    "bg-lime-100 text-lime-800 border-lime-300 dark:bg-lime-900/40 dark:text-lime-300 dark:border-lime-700",
  LOGEMENT_URBANISME:
    "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700",
  TRANSPORTS:
    "bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-900/40 dark:text-teal-300 dark:border-teal-700",
};

/**
 * The same hues as THEME_CATEGORY_COLORS, solid rather than tinted, for the accent bar the
 * subject page puts before a theme in its navigation and before a candidate in its table.
 *
 * A separate map and not a derivation: the badge palette pairs a 100-level background with an
 * 800-level text, and there is no rule that turns that pair into the single 500/600 fill an accent
 * bar needs. Deriving it by string surgery on Tailwind class names would break silently the day a
 * badge shade moves.
 *
 * Purely decorative wherever it is used: the theme is always named in text beside it, so the bar
 * carries no information of its own and is `aria-hidden`.
 */
export const THEME_ACCENT_BAR: Record<ThemeCategory, string> = {
  LOGEMENT_URBANISME: "bg-amber-500",
  SANTE: "bg-rose-600",
  SOCIAL_TRAVAIL: "bg-violet-600",
  EMPLOI_TRAVAIL: "bg-violet-600",
  RETRAITES: "bg-fuchsia-600",
  SOLIDARITES_PROTECTION_SOCIALE: "bg-pink-600",
  SOCIETE_DROITS_LIBERTES: "bg-blue-600",
  ECONOMIE_BUDGET: "bg-emerald-600",
  ENVIRONNEMENT_ENERGIE: "bg-green-600",
  SECURITE_JUSTICE: "bg-red-600",
  EDUCATION_RECHERCHE: "bg-indigo-600",
  CULTURE: "bg-purple-600",
  SPORT_JEUNESSE: "bg-yellow-600",
  EDUCATION_CULTURE: "bg-indigo-600",
  IMMIGRATION: "bg-orange-600",
  TRANSPORTS: "bg-teal-600",
  AGRICULTURE_ALIMENTATION: "bg-lime-600",
  NUMERIQUE_TECH: "bg-sky-600",
  AFFAIRES_ETRANGERES_DEFENSE: "bg-cyan-600",
  INSTITUTIONS: "bg-purple-600",
};

export const THEME_CATEGORY_ICONS: Record<ThemeCategory, string> = {
  ECONOMIE_BUDGET: "💰",
  SOCIAL_TRAVAIL: "👥",
  EMPLOI_TRAVAIL: "💼",
  RETRAITES: "🕰️",
  SOLIDARITES_PROTECTION_SOCIALE: "🤝",
  SOCIETE_DROITS_LIBERTES: "⚖️",
  SECURITE_JUSTICE: "🔒",
  ENVIRONNEMENT_ENERGIE: "🌿",
  SANTE: "🏥",
  EDUCATION_RECHERCHE: "📚",
  CULTURE: "🎭",
  SPORT_JEUNESSE: "⚽",
  EDUCATION_CULTURE: "📚",
  INSTITUTIONS: "🏛️",
  AFFAIRES_ETRANGERES_DEFENSE: "🌍",
  NUMERIQUE_TECH: "💻",
  IMMIGRATION: "🛂",
  AGRICULTURE_ALIMENTATION: "🌾",
  LOGEMENT_URBANISME: "🏠",
  TRANSPORTS: "🚆",
};
