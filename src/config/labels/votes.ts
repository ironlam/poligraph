import type { Chamber, ScrutinType, VotePosition } from "@/types";

// ============================================
// PARLIAMENTARY VOTES
// ============================================

export const VOTE_POSITION_LABELS: Record<VotePosition, string> = {
  POUR: "Pour",
  CONTRE: "Contre",
  ABSTENTION: "Abstention",
  NON_VOTANT: "Non-votant",
  ABSENT: "Absent",
};

export const VOTE_POSITION_COLORS: Record<VotePosition, string> = {
  POUR: "bg-green-100 text-green-800 border-green-300 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700",
  CONTRE:
    "bg-red-100 text-red-800 border-red-300 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700",
  ABSTENTION:
    "bg-yellow-100 text-yellow-800 border-yellow-300 dark:bg-yellow-900/40 dark:text-yellow-300 dark:border-yellow-700",
  NON_VOTANT:
    "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800/40 dark:text-slate-300 dark:border-slate-700",
  ABSENT:
    "bg-gray-100 text-gray-700 border-gray-300 dark:bg-gray-800/40 dark:text-gray-300 dark:border-gray-700",
};

export const VOTE_POSITION_DOT_COLORS: Record<VotePosition, string> = {
  POUR: "bg-green-500",
  CONTRE: "bg-red-500",
  ABSTENTION: "bg-yellow-500",
  NON_VOTANT: "bg-gray-500",
  ABSENT: "bg-gray-400",
};

// ============================================
// CHAMBER (Assemblée / Sénat)
// ============================================

export const CHAMBER_LABELS: Record<Chamber, string> = {
  AN: "Assemblée nationale",
  SENAT: "Sénat",
};

export const CHAMBER_SHORT_LABELS: Record<Chamber, string> = {
  AN: "AN",
  SENAT: "Sénat",
};

// ============================================
// SCRUTIN TYPE (amendment/final/motion/article)
// ============================================

export const SCRUTIN_TYPE_LABELS: Record<ScrutinType, string> = {
  AMENDEMENT: "Amendement",
  FINAL: "Texte final",
  MOTION: "Motion",
  ARTICLE: "Article",
  AUTRE: "Autre",
};

export const SCRUTIN_TYPE_COLORS: Record<ScrutinType, string> = {
  FINAL: "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300",
  MOTION: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  ARTICLE: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  AMENDEMENT: "bg-gray-100 text-gray-600 dark:bg-gray-800/40 dark:text-gray-400",
  AUTRE: "bg-gray-100 text-gray-600 dark:bg-gray-800/40 dark:text-gray-400",
};
