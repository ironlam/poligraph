import type { BudgetEdition } from "./edition";

export function ministryRanking(programmes: BudgetEdition["years"][number]["programmes"]) {
  const groups = new Map<string, number>();
  let unassigned = 0;
  for (const p of programmes) {
    // The source gives no allocation key for shared programmes.
    if (p.ministries.length !== 1) {
      unassigned += p.spent;
      continue;
    }
    const name = p.ministries[0]!;
    groups.set(name, (groups.get(name) ?? 0) + p.spent);
  }
  return {
    unassigned,
    rows: [...groups].sort(([a, x], [b, y]) => y - x || a.localeCompare(b, "fr")),
  };
}

export function officialRanking(
  rows: BudgetEdition["expenses"][number]["rows"],
  order: "count" | "amount" | "notes"
) {
  const groups = new Map<string, { name: string; amount: number; count: number; notes: number }>();
  for (const row of rows) {
    if (!row.official?.trim()) continue;
    const name = row.official.trim().replace(/\s+/g, " ").toLocaleUpperCase("fr");
    const person = groups.get(name) ?? { name, amount: 0, count: 0, notes: 0 };
    person.amount += Math.round(row.amount * 100);
    person.count++;
    if (row.noteAmount !== null) person.notes++;
    groups.set(name, person);
  }
  return [...groups.values()].sort(
    (a, b) => b[order] - a[order] || a.name.localeCompare(b.name, "fr")
  );
}
