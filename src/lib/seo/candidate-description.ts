import type { ThemeCategory } from "@/generated/prisma";
import { THEME_CATEGORY_LABELS } from "@/config/labels";
import { truncateAtWord } from "@/lib/presidentielle/measure-seo";

/** Describe only the published corpus. The same threshold and wording apply to every candidate. */
export function candidateDescription(
  name: string,
  stats: {
    measureCount: number;
    themesCoveredCount: number;
    topThemes: ThemeCategory[];
  }
): string {
  if (stats.measureCount < 10) {
    return truncateAtWord(
      `Les mesures documentées de ${name} pour la présidentielle 2027, par thème, avec leurs sources.`,
      155
    );
  }
  const base = `${stats.measureCount.toLocaleString("fr-FR")} mesures documentées de ${name} pour 2027 sur ${stats.themesCoveredCount} ${stats.themesCoveredCount === 1 ? "thème" : "thèmes"}, avec leurs sources.`;
  const invitation = " Comparez avec les autres candidats.";
  const themes = stats.topThemes.slice(0, 3).map((t) => THEME_CATEGORY_LABELS[t]);
  // Whole labels only: never cut a theme into a misleading fragment to fit a snippet.
  while (themes.length && `${base} ${themes.join(", ")}.${invitation}`.length > 155) themes.pop();
  if (themes.length) return `${base} ${themes.join(", ")}.${invitation}`;
  if (`${base}${invitation}`.length <= 155) return `${base}${invitation}`;
  return truncateAtWord(base, 155);
}
