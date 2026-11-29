export const COMPARE_CATEGORIES = [
  "deputes",
  "senateurs",
  "partis",
  "groupes",
  "ministres",
] as const;

export type CompareCategory = (typeof COMPARE_CATEGORIES)[number];

export const COMPARE_CATEGORY_LABELS: Record<CompareCategory, string> = {
  deputes: "Députés",
  senateurs: "Sénateurs",
  partis: "Partis",
  groupes: "Groupes parlementaires",
  ministres: "Ministres",
};

export const CATEGORY_MANDATE_TYPES: Partial<Record<CompareCategory, string[]>> = {
  deputes: ["DEPUTE"],
  senateurs: ["SENATEUR"],
  ministres: ["MINISTRE", "PREMIER_MINISTRE", "MINISTRE_DELEGUE", "SECRETAIRE_ETAT"],
};

export function isCategoryPolitician(cat: CompareCategory): boolean {
  return cat === "deputes" || cat === "senateurs" || cat === "ministres";
}

// ---------------------------------------------------------------------------
// Index de recherche du sélecteur (GET /api/compare/search-index?cat=…)
// ---------------------------------------------------------------------------

export interface ComparePoliticianEntry {
  slug: string;
  fullName: string;
  photoUrl: string | null;
  partyShortName: string | null;
  partyColor: string | null;
  /** Le mandat en cours qui place la personne dans la catégorie (DEPUTE, MINISTRE…). */
  mandateType: string;
}

export interface ComparePartyEntry {
  slug: string;
  name: string;
  shortName: string | null;
  color: string | null;
  logoUrl: string | null;
  memberCount: number;
}

export interface CompareGroupEntry {
  id: string;
  code: string;
  name: string;
  shortName: string | null;
  color: string | null;
  chamber: string;
  memberCount: number;
}

/**
 * Les candidats d'une seule catégorie : seule la liste de la catégorie demandée est remplie.
 * Le sélecteur ne propose que des personnes ayant un mandat en cours du bon type (573 députés au
 * plus), jamais les 36 000 fiches publiées.
 */
export type CompareSearchIndex =
  | { category: "deputes" | "senateurs" | "ministres"; politicians: ComparePoliticianEntry[] }
  | { category: "partis"; parties: ComparePartyEntry[] }
  | { category: "groupes"; groups: CompareGroupEntry[] };
