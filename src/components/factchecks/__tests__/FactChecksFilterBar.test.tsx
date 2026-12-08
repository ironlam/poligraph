import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/hooks/useFilterParams", () => ({
  useFilterParams: () => ({
    updateParams: vi.fn(),
    searchParams: new URLSearchParams(),
    isPending: false,
  }),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

vi.mock("@/components/factchecks/PoliticianFilterAutocomplete", () => ({
  PoliticianFilterAutocomplete: () => null,
}));

import { FactChecksFilterBar } from "@/components/factchecks/FactChecksFilterBar";

const baseProps = {
  currentFilters: { search: "", source: "", politician: "", directOnly: false },
  sources: [{ name: "AFP Factuel", count: 3 }],
  politicianContext: null,
};

describe("FactChecksFilterBar", () => {
  it("affiche son champ de recherche par défaut", () => {
    render(<FactChecksFilterBar {...baseProps} />);
    expect(
      screen.getByRole("combobox", { name: "Rechercher une déclaration" })
    ).toBeInTheDocument();
  });

  it("ne propose plus de liste de verdicts : l'échelle filtre", () => {
    render(<FactChecksFilterBar {...baseProps} />);
    expect(screen.queryByLabelText("Verdict")).toBeNull();
  });

  it("ouvre et referme le panneau des filtres", () => {
    render(<FactChecksFilterBar {...baseProps} />);
    const button = screen.getByRole("button", { name: /Filtres/ });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(button.getAttribute("aria-controls")!)).not.toBeNull();
  });

  it("compte les filtres actifs sur le bouton", () => {
    render(
      <FactChecksFilterBar
        {...baseProps}
        currentFilters={{ ...baseProps.currentFilters, source: "AFP Factuel", directOnly: true }}
      />
    );
    expect(screen.getByRole("button", { name: /Filtres\s*2 actifs/ })).toBeInTheDocument();
  });
});

describe("FactChecksFilterBar sur une liste déjà filtrée", () => {
  it("ouvre le panneau d'office pour garder les filtres à un geste", () => {
    render(<FactChecksFilterBar {...baseProps} defaultOpen />);
    expect(screen.getByRole("button", { name: /Filtres/ })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
  });

  // Copilot review of #1584: a pill tap used to leave the panel closed on the filtered list.
  it("ouvre le panneau quand la liste devient filtrée sans rechargement", () => {
    const { rerender } = render(<FactChecksFilterBar {...baseProps} />);
    const button = screen.getByRole("button", { name: /Filtres/ });
    expect(button).toHaveAttribute("aria-expanded", "false");
    rerender(<FactChecksFilterBar {...baseProps} defaultOpen />);
    expect(button).toHaveAttribute("aria-expanded", "true");
    rerender(<FactChecksFilterBar {...baseProps} defaultOpen={false} />);
    expect(button).toHaveAttribute("aria-expanded", "false");
  });
});
