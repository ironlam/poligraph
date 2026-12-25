import type { MandateType, PartyRole } from "@/generated/prisma";

/**
 * Prominence scoring configuration ("notoriété" on the site).
 *
 * Total score range: 0–1000. It measures political and media weight, never popularity.
 * Components:
 *   mandateWeight  (0–400) — current/past mandates, weighted by importance
 *   activityScore  (0–200) — votes, press mentions over 12 months, fact-checks
 *   mediaScore     (0–150) — press coverage over the last 3 months
 *   recencyBonus   (0–150) — boost for currently active politicians
 *   candidacyBonus (0–300) — declared or official candidate in the 2027 presidential election
 *
 * Judicial affairs play no part: a neutral site cannot rank someone higher because of them.
 * The public explanation on /methodologie#classement-notoriete is built from these constants.
 */

// === Mandate weights (higher = more important role) ===

export const MANDATE_WEIGHTS: Record<MandateType, number> = {
  PRESIDENT_REPUBLIQUE: 400,
  PREMIER_MINISTRE: 350,
  MINISTRE: 280,
  MINISTRE_DELEGUE: 250,
  SECRETAIRE_ETAT: 230,
  DEPUTE: 200,
  SENATEUR: 200,
  DEPUTE_EUROPEEN: 180,
  PRESIDENT_REGION: 160,
  VICE_PRESIDENT_REGION: 100,
  PRESIDENT_DEPARTEMENT: 140,
  VICE_PRESIDENT_DEPARTEMENT: 90,
  MAIRE: 120,
  // Sous MAIRE : un secteur parisien pèse moins qu'une commune, mais au-dessus
  // d'un adjoint, l'exécutif d'arrondissement étant une fonction propre.
  MAIRE_ARRONDISSEMENT: 90,
  // Same weight as MAIRE: an intercommunal presidency is an executive office of that rank.
  PRESIDENT_INTERCOMMUNALITE: 120,
  PRESIDENT_PARTI: 200,
  ADJOINT_MAIRE: 60,
  CONSEILLER_REGIONAL: 50,
  CONSEILLER_DEPARTEMENTAL: 50,
  CONSEILLER_MUNICIPAL: 40,
  OTHER: 30,
};

// Current mandate multiplier (vs past mandate)
export const CURRENT_MANDATE_MULTIPLIER = 1.0;
export const PAST_MANDATE_MULTIPLIER = 0.3;

// === Party role weights (for politicians without mandates) ===

export const PARTY_ROLE_WEIGHTS: Record<PartyRole, number> = {
  SECRETAIRE_GENERAL: 140,
  PORTE_PAROLE: 100,
  COORDINATEUR: 80,
  FONDATEUR: 80,
  PRESIDENT_HONNEUR: 40,
  MEMBRE: 0,
};

// === Press scale ===

/**
 * Press mentions follow a logarithmic scale: the first articles count the most, then each one adds
 * less, and the maximum is only reached at `saturation` mentions. A linear scale saturated at 30
 * articles, so a figure cited 30 times scored like one cited 1 300 times.
 */
export function pressPoints(mentions: number, max: number, saturation: number): number {
  if (mentions <= 0) return 0;
  const points = (max * Math.log1p(mentions)) / Math.log1p(saturation);
  return Math.min(Math.round(points), max);
}

// === Activity scoring ===

export const ACTIVITY_CONFIG = {
  // Points per vote (parliamentary participation)
  pointsPerVote: 0.5,
  maxVotePoints: 80,
  // Press mentions over the last 12 months, logarithmic (see pressPoints)
  pressMonths: 12,
  pressSaturation: 1000,
  maxPressPoints: 100,
  // Points per fact-check mention
  pointsPerFactCheck: 8,
  maxFactCheckPoints: 60,
};

// === Media scoring (press mentions over the last 3 months, logarithmic) ===

export const MEDIA_CONFIG = {
  maxMediaPoints: 150,
  recentMonths: 3,
  saturation: 500,
};

// === Recency bonus ===

export const RECENCY_CONFIG = {
  // Has current mandate
  currentMandateBonus: 150,
  // Has significant party role (non-MEMBRE, active)
  activePartyRoleBonus: 100,
  // Was active in last 5 years (ended mandate within 5y)
  recentlyActiveBonus: 50,
};

// === Presidential candidacy bonus ===

export const CANDIDACY_CONFIG = {
  // A declared 2027 candidate is who readers look for, whatever their mandates: without it Nathalie
  // Arthaud (152) ranks behind every sitting deputy named Nathalie (about 450).
  presidentialDeclaredBonus: 300,
};

// === Score caps (per component) ===

export const SCORE_CAPS = {
  mandate: 400,
  activity: 200,
  media: 150,
  recency: 150,
  total: 1000,
};

// === Publication status rules ===

export const STATUS_RULES = {
  // Auto-PUBLISHED if: has current mandate OR prominenceScore >= threshold
  publishThreshold: 150,
  // Auto-ARCHIVED if: deceased > 10 years OR no mandate and score < threshold
  archiveDeathYears: 10,
  archiveScoreThreshold: 50,
  // Auto-EXCLUDED if: matches exclusion criteria from CLAUDE.md
  // (foreign, deceased before 1958, born before 1920 without recent activity)
  excludeDeathBeforeYear: 1958,
  excludeBornBeforeYear: 1920,
  // Minimum data for PUBLISHED (at least photo OR biography)
  minDataForPublished: true,
};
