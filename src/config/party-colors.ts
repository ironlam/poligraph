// Predefined party colors for common French political nuance labels
// Shared between server (carte page) and client (PartyMap component)

export const PARTY_COLORS: Record<string, string> = {
  // Gauche
  LFI: "#BB1840",
  NFP: "#CC2443",
  PCF: "#C53030",
  PS: "#E8555E",
  EELV: "#48BB78",
  DVG: "#FC8181",
  LO: "#8B0000",
  // Centre
  RE: "#FFD966",
  MoDem: "#F6AD55",
  UDI: "#63B3ED",
  UC: "#FFA500",
  DVC: "#FFD9A0",
  // Droite
  LR: "#2B6CB0",
  DVD: "#BEE3F8",
  RN: "#1A365D",
  REC: "#0D1B2A",
  // Codes de la grille des nuances 2026 (carte des municipales), teintes des partis qu'on
  // leur associait jusqu'ici
  LEXG: "#8B0000",
  LCOM: "#C53030",
  LUG: "#CC2443",
  LSOC: "#E8555E",
  LVEC: "#48BB78",
  LECO: "#68D391",
  LDVG: "#FC8181",
  LUDI: "#63B3ED",
  LUC: "#FFA500",
  LDVC: "#FFD9A0",
  LLR: "#2B6CB0",
  LUD: "#4A7FC1",
  LDVD: "#BEE3F8",
  LRN: "#1A365D",
  LREC: "#0D1B2A",
  LDIV: "#CBD5E0",
  // Codes nuance non mappés
  LUXD: "#4A0E0E",
  LEXD: "#2D0A0A",
  LREG: "#6B8E6B",
  LUDR: "#1E3A5F",
  LHOR: "#90CDF4",
  LREN: "#FFD966",
  LDSV: "#D4C5A9",
  LMDM: "#F6AD55",
  // Divers
  DIV: "#CBD5E0",
  SE: "#A0AEC0",
  PRG: "#E89090",
  HOR: "#90CDF4",
};

export const NO_DATA_COLOR = "#e5e7eb";

/** Generate a consistent color for unknown party labels via simple hash */
function hashColor(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const h = Math.abs(hash) % 360;
  return `hsl(${h}, 55%, 50%)`;
}

export function getPartyColor(label: string | null): string {
  if (!label) return NO_DATA_COLOR;
  return PARTY_COLORS[label] ?? hashColor(label);
}

/** Returns "white" or a dark color based on perceived brightness of a hex background */
export function getContrastTextColor(hex: string): string {
  const cleaned = hex.replace("#", "");
  if (cleaned.length !== 6) return "white";
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  // Perceived brightness (ITU-R BT.601)
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 150 ? "#1a1a2e" : "white";
}
