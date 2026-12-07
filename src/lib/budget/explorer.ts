import cities from "@/data/budget/territoires.json";
import { BUDGET_PATH } from "@/config/budget-navigation";

export { cities };
export const largeCities = cities.filter((city) => city.largeCity);
export function cityLabel(city: (typeof cities)[number]) {
  if (city.code === "97411") return city.name + " (La Réunion)";
  if (city.code === "93066") return city.name + " (Seine-Saint-Denis)";
  return city.name;
}
export const purchasesPath = BUDGET_PATH + "/achats-et-frais";
export function purchasesHref(code: string, view = "marches") {
  return purchasesPath + "?" + new URLSearchParams({ territoire: code, vue: view });
}

export function matchesBudgetQuery(query: string, ...fields: string[]) {
  const fold = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("fr");
  const text = fold(fields.join(" "));
  return fold(query)
    .trim()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

const euro = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 2,
});
export function euros(value: number) {
  return euro.format(value);
}
export function dateLabel(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "UTC" }).format(
        new Date(date + "T12:00:00Z")
      )
    : date;
}
