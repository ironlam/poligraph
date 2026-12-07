import type { CensureSummary } from "@/lib/data/motions-de-censure";

/** Sentences of the censure block and of the meta description: counts read from the base only. */

function count(n: number, one: string, many: string): string {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;
}

/** "57 motions de censure votées depuis 2022, dont 39 après un 49.3 ; 1 adoptée." */
export function censureFiguresSentence(summary: CensureSummary): string {
  const since = summary.since ? ` depuis ${summary.since}` : "";
  const total = count(summary.total, "motion de censure votée", "motions de censure votées");
  const adopted = count(summary.adopted, "adoptée", "adoptées");
  return `${total}${since}, dont ${summary.afterArticle493.toLocaleString("fr-FR")} après un 49.3 ; ${adopted}.`;
}
