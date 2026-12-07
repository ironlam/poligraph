import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import Purchases from "./page";

vi.mock("@/lib/budget/edition", async () => ({
  getBudgetEdition: async () => (await import("@/data/budget/snapshot.json")).default,
}));

describe("Achats et frais de mandat", () => {
  it("distingue la ville de Nantes et la métropole et conserve le filtre dans la pagination", async () => {
    render(
      await Purchases({ searchParams: Promise.resolve({ territoire: "244400404", vue: "frais" }) })
    );
    expect(
      screen.getByRole("heading", { name: "Nantes Métropole · Frais de mandat publiés" })
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: /Déplacements des élus municipaux/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Suivante" })).toHaveAttribute(
      "href",
      expect.stringContaining("territoire=244400404&vue=frais")
    );
  });
  it("signale une couverture manquante sans attribuer un montant nul à la collectivité", async () => {
    render(
      await Purchases({ searchParams: Promise.resolve({ territoire: "67482", vue: "frais" }) })
    );
    expect(screen.getByText(/Aucun registre de frais recensé/)).toBeVisible();
    expect(screen.queryByText(/0 ligne/)).toBeNull();
  });
});
