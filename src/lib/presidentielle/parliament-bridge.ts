import type { ThemeCategory } from "@/generated/prisma";

/**
 * How a presidential subject lands on the parliamentary taxonomy.
 *
 * Measures use a finer taxonomy than the dossiers and scrutins, which still carry the historical
 * one (see `LEGACY_THEME_CATEGORIES`). Three presidential subjects fold into the broader
 * SOCIAL_TRAVAIL, and SOCIETE_DROITS_LIBERTES has no parliamentary counterpart: it maps to nothing
 * rather than to a guess. This is a thematic proximity, never a link between a measure and a text.
 */
export type ParliamentThemeScope = "same" | "broader";

export interface ParliamentThemeTarget {
  theme: ThemeCategory;
  scope: ParliamentThemeScope;
}

const BROADER: Partial<Record<ThemeCategory, ThemeCategory>> = {
  EDUCATION_RECHERCHE: "EDUCATION_CULTURE",
  CULTURE: "EDUCATION_CULTURE",
  SPORT_JEUNESSE: "EDUCATION_CULTURE",
  EMPLOI_TRAVAIL: "SOCIAL_TRAVAIL",
  RETRAITES: "SOCIAL_TRAVAIL",
  SOLIDARITES_PROTECTION_SOCIALE: "SOCIAL_TRAVAIL",
};

const NO_COUNTERPART: ReadonlySet<ThemeCategory> = new Set(["SOCIETE_DROITS_LIBERTES"]);

export function getParliamentThemeTarget(theme: ThemeCategory): ParliamentThemeTarget | null {
  if (NO_COUNTERPART.has(theme)) return null;
  const broader = BROADER[theme];
  return broader ? { theme: broader, scope: "broader" } : { theme, scope: "same" };
}

/**
 * The reverse reading: every measure theme that lands on one parliamentary theme, the theme itself
 * first. A fact-check carries the parliamentary vocabulary, so its programme block and its sitemap
 * gate must read the finer presidential themes too, or a measure leaves the block the day it is
 * reclassified.
 */
export function getMeasureThemesForParliamentTheme(theme: ThemeCategory): ThemeCategory[] {
  const finer = (Object.keys(BROADER) as ThemeCategory[]).filter((key) => BROADER[key] === theme);
  return [theme, ...finer];
}

/** [measure theme, parliamentary theme] pairs of the broader scope, for SQL that cannot call the function. */
export const BROADER_THEME_PAIRS: ReadonlyArray<readonly [ThemeCategory, ThemeCategory]> = (
  Object.entries(BROADER) as Array<[ThemeCategory, ThemeCategory]>
).map(([measureTheme, parliamentTheme]) => [measureTheme, parliamentTheme] as const);
