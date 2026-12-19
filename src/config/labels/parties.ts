import type { PartyRole } from "@/types";

// ============================================
// PARTY LEADERSHIP TITLE SUGGESTIONS
// ============================================

export const PARTY_LEADERSHIP_TITLE_SUGGESTIONS: Record<string, string> = {
  RN: "Président(e)",
  LR: "Président(e)",
  RE: "Secrétaire général(e)",
  PS: "Premier(ère) secrétaire",
  EELV: "Secrétaire national(e)",
  PCF: "Secrétaire national(e)",
  LFI: "Coordinateur(trice)",
  MoDem: "Président(e)",
  REC: "Président(e)",
};

// ============================================
// PARTY ROLES
// ============================================

export const PARTY_ROLE_LABELS: Record<PartyRole, string> = {
  MEMBRE: "Membre",
  FONDATEUR: "Fondateur",
  PORTE_PAROLE: "Porte-parole",
  COORDINATEUR: "Coordinateur",
  PRESIDENT_HONNEUR: "Président d'honneur",
  SECRETAIRE_GENERAL: "Secrétaire général",
};

export function feminizePartyRole(label: string, civility?: string | null): string {
  if (civility !== "Mme") return label;
  return label
    .replace("Fondateur", "Fondatrice")
    .replace("Coordinateur", "Coordinatrice")
    .replace("Président d'honneur", "Présidente d'honneur")
    .replace("Secrétaire général", "Secrétaire générale");
}
