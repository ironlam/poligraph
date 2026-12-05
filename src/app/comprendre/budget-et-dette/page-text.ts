import type { BudgetData, BudgetDecision } from "@/lib/data/budget";
import {
  PUBLIC_DEBT,
  PUBLIC_DEBT_COMPONENTS,
  PUBLIC_DEBT_TOTAL,
} from "@/config/finances-publiques";

/** Title, description and derived values of the budget and debt page: counts and dates only. */

export function allDecisions(data: BudgetData): BudgetDecision[] {
  return data.textes.flatMap((t) => t.decisions);
}

export function decisionCountLabel(n: number): string {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? "votes structurants" : "vote structurant"}`;
}

export function pageTitle(year: number): string {
  return `Budget ${year} et dette publique : les votes et les chiffres`;
}

export function pageDescription(data: BudgetData): string {
  const votes =
    data.total > 0
      ? `${decisionCountLabel(data.total)} du budget ${data.year} à l'Assemblée nationale et au Sénat, avec leur résultat`
      : `Les votes du budget ${data.year} à l'Assemblée nationale et au Sénat`;
  return `${votes}, et la dette publique : ${PUBLIC_DEBT.value} ${PUBLIC_DEBT.period.toLowerCase()} selon l'Insee, répartie entre l'État, la Sécurité sociale et les collectivités. Chiffres sourcés, sans commentaire.`;
}

/** Share of each sub-sector in the total, in percent, for the bar and its legend. */
export function debtShares(): Array<{ id: string; share: number }> {
  return PUBLIC_DEBT_COMPONENTS.map((c) => ({
    id: c.id,
    share: (c.amount / PUBLIC_DEBT_TOTAL) * 100,
  }));
}

export function formatBillions(amount: number): string {
  return `${amount.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Md€`;
}

export function formatShare(share: number): string {
  return `${share.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} %`;
}

export function formatIsoDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
