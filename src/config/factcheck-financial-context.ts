import type { DeclarationType } from "@/generated/prisma";

export const FINANCIAL_CONTEXT_TOPICS = ["PATRIMOINE", "REVENUS", "INDEMNITES"] as const;
export type FinancialContextTopic = (typeof FINANCIAL_CONTEXT_TOPICS)[number];
export const FINANCIAL_CONTEXT_LABELS: Record<FinancialContextTopic, string> = {
  PATRIMOINE: "Patrimoine personnel",
  REVENUS: "Revenus personnels",
  INDEMNITES: "Indemnités personnelles",
};
export const FINANCIAL_DECLARATION_LABELS: Record<DeclarationType, string> = {
  PATRIMOINE_DEBUT_MANDAT: "Déclaration de patrimoine de début de mandat",
  PATRIMOINE_FIN_MANDAT: "Déclaration de patrimoine de fin de mandat",
  PATRIMOINE_MODIFICATION: "Modification de déclaration de patrimoine",
  INTERETS: "Déclaration d’intérêts",
};
