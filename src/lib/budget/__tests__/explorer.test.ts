import { describe, it, expect } from "vitest";
import data from "@/data/budget/snapshot.json";
import {
  cities,
  cityLabel,
  largeCities,
  dateLabel,
  euros,
  matchesBudgetQuery,
  purchasesHref,
} from "../explorer";

describe("budget et dette", () => {
  it("retrouve un programme ou un élu en ignorant les accents et l'ordre des mots", () => {
    expect(
      matchesBudgetQuery("  recherche SUPERIEUR ", "Recherche et enseignement supérieur")
    ).toBe(true);
    expect(matchesBudgetQuery("150 justice", "Programme 150")).toBe(false);
  });
  it("conserve la précision du registre et les dates partielles de Nantes", () => {
    expect(euros(169.5)).toContain("169,50");
    expect(dateLabel("9-11 Octobre 2024")).toBe("9-11 Octobre 2024");
    expect(dateLabel("2022-11-14")).toContain("2022");
  });
  it("rattache les achats à un acheteur unique et les frais à un registre officiel", () => {
    expect(new Set(cities.map((c) => c.siret)).size).toBe(cities.length);
    for (const city of cities) {
      expect(purchasesHref(city.code, "frais")).toContain("territoire=" + city.code + "&vue=frais");
    }
    for (const register of data.expenses) {
      expect(cities.some((c) => c.code === register.code)).toBe(true);
      for (const row of register.rows) {
        expect(Number.isFinite(row.amount)).toBe(true);
        if (row.receipt) expect(new URL(row.receipt).origin).toBe(new URL(register.source).origin);
      }
    }
  });
  it("fait correspondre les grandes communes à la balance et distingue les homonymes", () => {
    expect(new Set(largeCities.map((c) => c.code))).toEqual(
      new Set(data.municipalFees.rows.map((r) => r.code))
    );
    expect(largeCities.filter((c) => c.name === "Saint-Denis").map(cityLabel)).toEqual([
      "Saint-Denis (Seine-Saint-Denis)",
      "Saint-Denis (La Réunion)",
    ]);
    for (const name of ["Paris", "Marseille", "Lyon"]) {
      expect(largeCities.some((c) => c.name === name)).toBe(true);
    }
  });
  it("additionne les titres en centimes et garde le périmètre annuel du programme 150", () => {
    const p = data.years.find((y) => y.year === 2025)!.programmes.find((p) => p.code === "150")!;
    expect(p.spent).toBe(43115389190 + 1488324808283);
    expect(p.ministries).toContain("Enseignement supérieur et recherche");
    for (const year of data.years) {
      expect(new Set(year.programmes.map((p) => p.code)).size).toBe(year.programmes.length);
      expect(
        year.programmes.every((p) => [p.initial, p.open, p.spent].every(Number.isSafeInteger))
      ).toBe(true);
    }
  });
});
