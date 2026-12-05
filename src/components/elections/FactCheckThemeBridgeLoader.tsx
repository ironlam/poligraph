import type { ThemeCategory } from "@/generated/prisma";
import { ThemeFactChecks } from "@/components/factchecks/ThemeFactChecks";
import { THEME_CATEGORY_LABELS } from "@/config/labels";
import { SCRUTIN_THEMES, type ScrutinTheme } from "@/config/scrutin-themes";
import {
  getThemeFactChecks,
  type ThemeFactChecks as ThemeFactChecksData,
} from "@/lib/data/factcheck-theme";
import { getParliamentThemeTarget } from "@/lib/presidentielle/parliament-bridge";

/** Same bar for every subject: below it the block would show one or two isolated claims. */
export const MIN_THEME_FACTCHECKS = 3;

function isScrutinTheme(theme: ThemeCategory): theme is ScrutinTheme {
  return (SCRUTIN_THEMES as readonly string[]).includes(theme);
}

/**
 * Fact-checks on the declared candidates' statements, under a presidential subject. Fact-checks
 * carry the parliamentary themes, so the subject is mapped by `getParliamentThemeTarget`, the one
 * correspondence table: three subjects land on a broader theme and say so, one has no counterpart
 * and shows nothing. A failed read hides the block, the page stands without it.
 */
export async function FactCheckThemeBridgeLoader({ theme }: { theme: ThemeCategory }) {
  const target = getParliamentThemeTarget(theme);
  if (target === null || !isScrutinTheme(target.theme)) return null;

  let data: ThemeFactChecksData;
  try {
    data = await getThemeFactChecks(target.theme, "candidates");
  } catch {
    return null;
  }
  if (data.total < MIN_THEME_FACTCHECKS) return null;

  const label = THEME_CATEGORY_LABELS[target.theme];
  return (
    <ThemeFactChecks
      id="fact-checks"
      title={`Déclarations vérifiées sur le thème « ${label} »`}
      data={data}
      className="rounded-xl border border-border bg-card p-5"
      intro={
        <>
          {data.total.toLocaleString("fr-FR")} déclarations de candidats déclarés à la
          présidentielle 2027 ont été vérifiées par des rédactions sur ce thème. Voici les plus
          récentes.
          {target.scope === "broader" &&
            " Cette catégorie est plus large que le sujet de cette page : elle regroupe aussi d'autres questions sociales."}
        </>
      }
    />
  );
}
