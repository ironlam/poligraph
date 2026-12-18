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
  it("relie les frais de Paris à ses comptes et conserve la ville vers les marchés", async () => {
    render(
      await Purchases({ searchParams: Promise.resolve({ territoire: "75056", vue: "frais" }) })
    );
    expect(
      screen.getByRole("heading", { name: /Paris · Frais inscrits au budget principal/ })
    ).toBeVisible();
    const source = screen.getByRole("link", { name: /Vérifier les lignes comptables/ });
    expect(new URL(source.getAttribute("href")!).searchParams.get("where")).toContain(
      'siren="217500016"'
    );
    expect(screen.getByRole("link", { name: "Marchés publics" })).toHaveAttribute(
      "href",
      expect.stringContaining("territoire=75056")
    );
    expect(screen.queryByText(/0 ligne/)).toBeNull();
  });
  it("signale une couverture manquante sans attribuer un montant nul à la collectivité", async () => {
    render(
      await Purchases({ searchParams: Promise.resolve({ territoire: "67482", vue: "frais" }) })
    );
    expect(screen.getByText(/Aucun registre de frais recensé/)).toBeVisible();
    expect(screen.queryByText(/0 ligne/)).toBeNull();
  });
});
