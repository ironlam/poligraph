/**
 * Which legislative dossier an activity declared to the HATVP directory is about.
 *
 * The directory never names the elected official met, and its "objet" is free text written by the
 * organisation. A fiche is tied to a dossier only when its text names the dossier without doubt:
 *
 * - BUDGET_YEAR: "projet de loi de finances pour 2026", "PLF 2026", "PLFSS pour 2026"… The yearly
 *   budget texts have one title per year, so the year designates a single dossier. Amending budget
 *   laws ("rectificative", "fin de gestion") are left out: several exist in a year.
 * - TEXT_NUMBER: "proposition de loi n° 1100", "projet de loi n°1906", matched against the number
 *   of the dossier's initial AN text, only when the legislature is certain: the fiche names the
 *   current one ("XVIIe législature", "17e législature"), or names none and its whole exercise
 *   falls inside the current legislature. A fiche naming another legislature, or whose exercise
 *   spans the 2024 dissolution without naming one, is left out: numbers restart with each
 *   legislature. A fiche that mentions the Sénat is left out too (Senate numbering).
 *
 * Anything else stays unlinked and is not stored: a dossier page shows no organisation on a guess.
 * Measured on the directory of 2027-01-01: about 7,000 fiches name a budget text, 18 a text number.
 */

export type DossierLinkRule = "BUDGET_YEAR" | "TEXT_NUMBER";

export interface DossierLinkIndex {
  /** Dossier id of "Projet de loi de finances pour YYYY", by year. */
  financeByYear: ReadonlyMap<number, string>;
  /** Dossier id of "Projet de loi de financement de la sécurité sociale pour YYYY", by year. */
  socialSecurityByYear: ReadonlyMap<number, string>;
  /** Dossier id by initial AN text: "PION-1100" (proposition) or "PRJL-1906" (projet). */
  byTextNumber: ReadonlyMap<string, string>;
  /** First day of the legislature whose text numbers `byTextNumber` holds. */
  legislatureStart: Date;
}

export interface DossierLink {
  dossierId: string;
  rule: DossierLinkRule;
}

/** 17th legislature, first sitting (Assemblée nationale, 18 July 2024). */
export const CURRENT_LEGISLATURE = 17;
export const CURRENT_LEGISLATURE_START = new Date("2024-07-18T00:00:00Z");

const SOCIAL_SECURITY =
  /\b(?:projet\s+de\s+loi\s+de\s+financement\s+de\s+la\s+s[ée]curit[ée]\s+sociale|PLFSS)\s*(?:pour\s+)?(?:l['’]ann[ée]e\s+)?(20\d\d)\b/iu;
const FINANCE =
  /\b(?:projet\s+de\s+loi\s+de\s+finances|PLF)\s*(?:initiale?\s+)?(?:pour\s+)?(?:l['’]ann[ée]e\s+)?(20\d\d)\b/iu;
const AMENDING_BUDGET =
  /rectificati|fin\s+de\s+gestion|approbation\s+des\s+comptes|r[ée]sultats\s+de\s+la\s+gestion/iu;
const TEXT_NUMBER =
  /\b(proposition|projet)s?\s+de\s+loi\s+(?:organique\s+)?n\s*[°ºo]\s*(\d{2,4})\b/iu;
const SENATE = /s[ée]nat/iu;
/** "XVIe législature", "16e législature", "16ème législature". */
const LEGISLATURE = /\b([XVI]+|\d{1,2})\s*(?:e|è|ème|eme)\s+l[ée]gislature\b/iu;

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10 };
function romanToNumber(value: string): number {
  let total = 0;
  for (let i = 0; i < value.length; i++) {
    const current = ROMAN[value[i]!.toUpperCase()] ?? 0;
    const next = ROMAN[value[i + 1]?.toUpperCase() ?? ""] ?? 0;
    total += current < next ? -current : current;
  }
  return total;
}

/** Legislature named by the text, or null when none is named. */
export function namedLegislature(text: string): number | null {
  const match = LEGISLATURE.exec(text);
  if (!match) return null;
  return /^\d+$/.test(match[1]!) ? Number(match[1]) : romanToNumber(match[1]!);
}

/** Title of a yearly budget dossier, as the AN data names it, to build the index. */
export function budgetDossierYear(
  title: string
): { kind: "finance" | "socialSecurity"; year: number } | null {
  const social = /^projet de loi de financement de la s[ée]curit[ée] sociale pour (20\d\d)$/iu.exec(
    title.trim()
  );
  if (social) return { kind: "socialSecurity", year: Number(social[1]) };
  const finance = /^projet de loi de finances pour (20\d\d)$/iu.exec(title.trim());
  if (finance) return { kind: "finance", year: Number(finance[1]) };
  return null;
}

/** "PIONANR5L17B1100" → "PION-1100" for the current legislature, null otherwise. */
export function textNumberKey(documentExternalId: string | null): string | null {
  if (!documentExternalId) return null;
  const match = /^(PION|PRJL)ANR5L(\d+)B(\d+)$/.exec(documentExternalId);
  if (!match || Number(match[2]) !== CURRENT_LEGISLATURE) return null;
  return `${match[1]}-${Number(match[3])}`;
}

export function linkActivityToDossier(
  object: string,
  exercise: { start: Date | null; end: Date | null },
  index: DossierLinkIndex
): DossierLink | null {
  const social = SOCIAL_SECURITY.exec(object);
  if (social) {
    if (AMENDING_BUDGET.test(object)) return null;
    const dossierId = index.socialSecurityByYear.get(Number(social[1]));
    return dossierId ? { dossierId, rule: "BUDGET_YEAR" } : null;
  }
  const finance = FINANCE.exec(object);
  if (finance) {
    if (AMENDING_BUDGET.test(object)) return null;
    const dossierId = index.financeByYear.get(Number(finance[1]));
    return dossierId ? { dossierId, rule: "BUDGET_YEAR" } : null;
  }
  const text = TEXT_NUMBER.exec(object);
  if (text) {
    if (SENATE.test(object)) return null;
    const legislature = namedLegislature(object);
    if (legislature !== null && legislature !== CURRENT_LEGISLATURE) return null;
    if (legislature === null && (!exercise.start || exercise.start < index.legislatureStart)) {
      return null;
    }
    const kind = text[1]!.toLowerCase() === "proposition" ? "PION" : "PRJL";
    const dossierId = index.byTextNumber.get(`${kind}-${Number(text[2])}`);
    return dossierId ? { dossierId, rule: "TEXT_NUMBER" } : null;
  }
  return null;
}
