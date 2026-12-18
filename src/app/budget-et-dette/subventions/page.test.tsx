import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Grants from "./page";
import snapshot from "@/data/budget/snapshot.json";

vi.mock("@/lib/budget/edition", () => ({
  getBudgetEdition: async () => (await import("@/data/budget/snapshot.json")).default,
}));

describe("Subventions de l’État", () => {
  it.each([
    [
      "associations",
      "Associations aidées par l’État",
      "Montant recensé",
      snapshot.funding.associations,
    ],
    [
      "entreprises",
      "Subventions directes de minimis aux entreprises",
      "Montant octroyé (ESB)",
      snapshot.funding.companies.at(-1)!,
    ],
    [
      "presse",
      "Aides à la presse versées aux sociétés éditrices",
      "Montant versé",
      snapshot.funding.press,
    ],
  ] as const)(
    "rattache le classement %s à son exercice et à ses sources",
    async (vue, heading, measure, register) => {
      render(await Grants({ searchParams: Promise.resolve({ vue }) }));
      expect(screen.getByRole("heading", { name: heading })).toBeVisible();
      expect(screen.getByText("Exercice " + register.year)).toBeVisible();
      expect(screen.getByRole("columnheader", { name: measure })).toBeVisible();
      const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
      expect(rows.length).toBe(register.rows.length);
      const first = register.rows[0]!;
      expect(within(rows[0]!).getByRole("link", { name: first.name })).toHaveAttribute(
        "href",
        first.source
      );
    }
  );
});
