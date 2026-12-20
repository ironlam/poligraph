import type {
  AnalysisSourceType,
  GroupPosition,
  PlatformUpdateType,
  PublicationStatus,
} from "@/types";
import type {
  AffairPoliticianJudgment,
  PolicyTitleConfidence,
  PolicyTitleSource,
  PolicyTitleStatus,
  RegenerationStatus,
} from "@/generated/prisma";

// ============================================
// PHOTO SOURCES (admin forms)
// ============================================

export const PHOTO_SOURCES = [
  { value: "assemblee-nationale", label: "Assemblée nationale" },
  { value: "senat", label: "Sénat" },
  { value: "gouvernement", label: "Gouvernement" },
  { value: "hatvp", label: "HATVP" },
  { value: "nosdeputes", label: "NosDéputés.fr" },
  { value: "wikidata", label: "Wikidata" },
  { value: "manual", label: "Manuel" },
] as const;

// ---------------------------------------------------------------------------
// Publication Status
// ---------------------------------------------------------------------------

export const PUBLICATION_STATUS_LABELS: Record<PublicationStatus, string> = {
  PUBLISHED: "Publié",
  DRAFT: "Brouillon",
  ARCHIVED: "Archivé",
  EXCLUDED: "Exclu",
  REJECTED: "Rejeté",
};

export const PUBLICATION_STATUS_STYLES: Record<PublicationStatus, string> = {
  PUBLISHED: "bg-emerald-50 text-emerald-700 border-emerald-300",
  DRAFT: "bg-amber-50 text-amber-700 border-amber-300",
  ARCHIVED: "bg-slate-50 text-slate-500 border-slate-300",
  EXCLUDED: "bg-red-50 text-red-600 border-red-300",
  REJECTED: "bg-red-50 text-red-600 border-red-300",
};

export const PUBLICATION_STATUS_OPTIONS: { value: PublicationStatus; label: string }[] = [
  { value: "PUBLISHED", label: "Publié" },
  { value: "DRAFT", label: "Brouillon" },
  { value: "ARCHIVED", label: "Archivé" },
  { value: "EXCLUDED", label: "Exclu" },
  { value: "REJECTED", label: "Rejeté" },
];

// ---------------------------------------------------------------------------
// Platform Update Types
// ---------------------------------------------------------------------------

export const PLATFORM_UPDATE_TYPE_LABELS: Record<PlatformUpdateType, string> = {
  DATA_IMPORT: "Import de données",
  NEW_FEATURE: "Nouveauté",
  IMPROVEMENT: "Amélioration",
  RELEASE: "Mise à jour",
};

export const PLATFORM_UPDATE_TYPE_ICONS: Record<PlatformUpdateType, string> = {
  DATA_IMPORT: "📦",
  NEW_FEATURE: "✨",
  IMPROVEMENT: "🔧",
  RELEASE: "🚀",
};

export const GROUP_POSITION_LABELS: Record<GroupPosition, string> = {
  POUR: "Pour",
  CONTRE: "Contre",
  ABSTENTION: "Abstention",
};

export const ANALYSIS_SOURCE_TYPE_LABELS: Record<AnalysisSourceType, string> = {
  DEBATE_TRANSCRIPT: "Débats parlementaires",
  STRUCTURED_DATA: "Données structurées",
};

// ---------------------------------------------------------------------------
// Affair matching (admin review of the resolver's decisions)
// ---------------------------------------------------------------------------

export const AFFAIR_POLITICIAN_JUDGMENT_LABELS: Record<AffairPoliticianJudgment, string> = {
  SAME: "Même personne",
  UNDECIDED: "Indécis",
  NO_MATCH: "Sans candidat",
  NOT_SAME: "Autre personne",
  MANUAL_OVERRIDE: "Décision manuelle",
};

// ---------------------------------------------------------------------------
// Policy titles (admin moderation queue of generated scrutin titles)
// ---------------------------------------------------------------------------

export const POLICY_TITLE_STATUS_LABELS: Record<PolicyTitleStatus, string> = {
  DRAFT: "Brouillon",
  NEEDS_REVIEW: "À relire",
  APPROVED: "Approuvé",
  REJECTED: "Rejeté",
  STALE: "Périmé",
};

/** Under a "Confiance" heading. */
export const POLICY_TITLE_CONFIDENCE_LABELS: Record<PolicyTitleConfidence, string> = {
  HIGH: "Haute",
  MEDIUM: "Moyenne",
  LOW: "Basse",
};

/** Standing alone, as a badge or a button. */
export const POLICY_TITLE_CONFIDENCE_BADGE_LABELS: Record<PolicyTitleConfidence, string> = {
  HIGH: "Confiance haute",
  MEDIUM: "Confiance moyenne",
  LOW: "Confiance basse",
};

export const POLICY_TITLE_SOURCE_LABELS: Record<PolicyTitleSource, string> = {
  DETERMINISTIC: "Règles automatiques",
  LLM: "Modèle de langage",
  MANUAL: "Saisie manuelle",
  FALLBACK: "Repli",
};

export const REGENERATION_STATUS_LABELS: Record<RegenerationStatus, string> = {
  idle: "Au repos",
  queued: "En file d'attente",
  running: "En cours",
  failed: "Échec",
};
