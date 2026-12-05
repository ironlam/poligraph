import { describe, expect, it } from "vitest";
import { THEMES_IN_ORDER } from "../themes";
import {
  BROADER_THEME_PAIRS,
  getMeasureThemesForParliamentTheme,
  getParliamentThemeTarget,
} from "../parliament-bridge";
import { LEGACY_THEME_CATEGORIES } from "@/lib/theme-utils";

describe("getParliamentThemeTarget", () => {
  it("garde le même thème quand le Parlement le connaît", () => {
    expect(getParliamentThemeTarget("SANTE")).toEqual({ theme: "SANTE", scope: "same" });
  });

  it("replie les thèmes présidentiels fins sur la catégorie sociale, signalée comme plus large", () => {
    for (const theme of [
      "EMPLOI_TRAVAIL",
      "RETRAITES",
      "SOLIDARITES_PROTECTION_SOCIALE",
    ] as const) {
      expect(getParliamentThemeTarget(theme)).toEqual({
        theme: "SOCIAL_TRAVAIL",
        scope: "broader",
      });
    }
  });

  it("ne devine rien pour un thème sans équivalent parlementaire", () => {
    expect(getParliamentThemeTarget("SOCIETE_DROITS_LIBERTES")).toBeNull();
  });

  it("n'oriente jamais vers un thème que les dossiers n'utilisent pas", () => {
    const legacy = new Set<string>(LEGACY_THEME_CATEGORIES);
    for (const theme of THEMES_IN_ORDER) {
      const target = getParliamentThemeTarget(theme);
      if (target !== null) expect(legacy.has(target.theme)).toBe(true);
    }
  });
});

describe("getMeasureThemesForParliamentTheme", () => {
  it("lit les deux thèmes issus de l'ancien thème éducation et culture", () => {
    expect(getMeasureThemesForParliamentTheme("EDUCATION_CULTURE")).toEqual([
      "EDUCATION_CULTURE",
      "EDUCATION_RECHERCHE",
      "CULTURE",
      "SPORT_JEUNESSE",
    ]);
  });

  it("lit les thèmes sociaux fins depuis la catégorie sociale parlementaire", () => {
    expect(getMeasureThemesForParliamentTheme("SOCIAL_TRAVAIL")).toEqual([
      "SOCIAL_TRAVAIL",
      "EMPLOI_TRAVAIL",
      "RETRAITES",
      "SOLIDARITES_PROTECTION_SOCIALE",
    ]);
  });

  it("ne lit que le thème lui-même quand aucun thème fin ne s'y replie", () => {
    expect(getMeasureThemesForParliamentTheme("SANTE")).toEqual(["SANTE"]);
  });

  it("reste l'inverse exact du repli, pour que le sitemap et le bloc programme concordent", () => {
    for (const [measureTheme, parliamentTheme] of BROADER_THEME_PAIRS) {
      expect(getParliamentThemeTarget(measureTheme)).toEqual({
        theme: parliamentTheme,
        scope: "broader",
      });
      expect(getMeasureThemesForParliamentTheme(parliamentTheme)).toContain(measureTheme);
    }
  });
});
