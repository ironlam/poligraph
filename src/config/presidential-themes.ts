import type { ThemeCategory } from "@/generated/prisma";

/** Taxonomie des nouvelles mesures présidentielles 2027. */
export const THEMES_IN_ORDER = [
  "LOGEMENT_URBANISME",
  "SANTE",
  "EMPLOI_TRAVAIL",
  "RETRAITES",
  "SOLIDARITES_PROTECTION_SOCIALE",
  "ECONOMIE_BUDGET",
  "ENVIRONNEMENT_ENERGIE",
  "SECURITE_JUSTICE",
  "SOCIETE_DROITS_LIBERTES",
  "EDUCATION_RECHERCHE",
  "CULTURE",
  "SPORT_JEUNESSE",
  "IMMIGRATION",
  "TRANSPORTS",
  "AGRICULTURE_ALIMENTATION",
  "NUMERIQUE_TECH",
  "AFFAIRES_ETRANGERES_DEFENSE",
  "INSTITUTIONS",
] as const satisfies readonly ThemeCategory[];
