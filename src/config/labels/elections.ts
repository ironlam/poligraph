import type { ElectionScope, ElectionStatus, ElectionType, SuffrageType } from "@/types";

// ============================================
// ELECTIONS
// ============================================

export const ELECTION_TYPE_LABELS: Record<ElectionType, string> = {
  PRESIDENTIELLE: "Présidentielle",
  LEGISLATIVES: "Législatives",
  SENATORIALES: "Sénatoriales",
  MUNICIPALES: "Municipales",
  DEPARTEMENTALES: "Départementales",
  REGIONALES: "Régionales",
  EUROPEENNES: "Européennes",
  REFERENDUM: "Référendum",
};

export const ELECTION_TYPE_ICONS: Record<ElectionType, string> = {
  PRESIDENTIELLE: "🏛️",
  LEGISLATIVES: "🏛️",
  SENATORIALES: "🏛️",
  MUNICIPALES: "🏘️",
  DEPARTEMENTALES: "🗺️",
  REGIONALES: "🗺️",
  EUROPEENNES: "🇪🇺",
  REFERENDUM: "🗳️",
};

export const ELECTION_STATUS_LABELS: Record<ElectionStatus, string> = {
  UPCOMING: "À venir",
  REGISTRATION: "Inscriptions",
  CANDIDACIES: "Candidatures",
  CAMPAIGN: "Campagne",
  ROUND_1: "1er tour",
  BETWEEN_ROUNDS: "Entre-deux-tours",
  ROUND_2: "2nd tour",
  COMPLETED: "Terminée",
};

export const ELECTION_STATUS_COLORS: Record<ElectionStatus, string> = {
  UPCOMING:
    "bg-gray-100 text-gray-800 border-gray-300 dark:bg-gray-800/40 dark:text-gray-300 dark:border-gray-700",
  REGISTRATION:
    "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700",
  CANDIDACIES:
    "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-900/40 dark:text-indigo-300 dark:border-indigo-700",
  CAMPAIGN:
    "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-700",
  ROUND_1:
    "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-700",
  BETWEEN_ROUNDS:
    "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700",
  ROUND_2:
    "bg-red-100 text-red-800 border-red-300 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700",
  COMPLETED:
    "bg-green-100 text-green-800 border-green-300 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700",
};

export const ELECTION_SCOPE_LABELS: Record<ElectionScope, string> = {
  NATIONAL: "National",
  REGIONAL: "Régional",
  DEPARTMENTAL: "Départemental",
  MUNICIPAL: "Municipal",
  EUROPEAN: "Européen",
};

export const SUFFRAGE_TYPE_LABELS: Record<SuffrageType, string> = {
  DIRECT: "Suffrage universel direct",
  INDIRECT: "Suffrage indirect",
};

// ============================================
// NUANCES POLITIQUES (candidatures)
// ============================================

// Maps nuance codes (used in candidatures CSVs) to party shortName in our DB
// Includes both L-prefixed codes (municipales) and unprefixed codes (législatives 2024)
export const NUANCE_POLITIQUE_MAPPING: Record<string, string> = {
  // Extrême gauche
  LEXG: "LO", // Lutte Ouvrière
  EXG: "LO", // Extrême gauche (législatives 2024)
  LCOM: "PCF", // Parti communiste
  COM: "PCF", // Communiste (législatives 2024)
  LRDG: "PCF", // Régionalistes de gauche / ancienne étiquette
  LFI: "LFI", // La France Insoumise

  // Gauche
  LUG: "NFP", // Union de gauche → Nouveau Front Populaire
  UG: "NFP", // Union de la gauche / NFP (législatives 2024)
  LSOC: "PS", // Parti socialiste
  SOC: "PS", // Socialiste (législatives 2024)
  LDVG: "DVG", // Divers gauche
  DVG: "DVG", // Divers gauche (législatives 2024)
  DSV: "DVG", // Divers gauche variante (législatives 2024)
  LVEC: "EELV", // Écologistes
  LECO: "EELV", // Écologistes (variante)
  ECO: "EELV", // Écologiste (législatives 2024)
  LRG: "PRG", // Parti radical de gauche

  // Centre
  LREM: "RE", // Renaissance (ex-LREM)
  ENS: "RE", // Ensemble / macronistes (législatives 2024)
  LMC: "RE", // Majorité présidentielle
  LMDM: "MoDem", // MoDem
  HOR: "HOR", // Horizons (législatives 2024)
  LUDI: "UDI", // UDI
  UDI: "UDI", // UDI (législatives 2024)
  LUC: "UC", // Union centriste
  LDVC: "DVC", // Divers centre

  // Droite
  LLR: "LR", // Les Républicains
  LR: "LR", // Les Républicains (législatives 2024)
  LDVD: "DVD", // Divers droite
  DVD: "DVD", // Divers droite (législatives 2024)
  LUD: "LR", // Union de la droite

  // Extrême droite
  LRN: "RN", // Rassemblement National
  RN: "RN", // Rassemblement National (législatives 2024)
  LREC: "REC", // Reconquête
  REC: "REC", // Reconquête (législatives 2024)
  LEXD: "RN", // Extrême droite (générique)
  UXD: "RN", // Union extrême droite (législatives 2024)

  // Divers
  LDIV: "DIV", // Divers
  DIV: "DIV", // Divers (législatives 2024)
  LAUT: "DIV", // Autres
  REG: "REG", // Régionaliste (législatives 2024)
};
