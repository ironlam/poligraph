import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PartyAxisComparison } from "../PartyAxisComparison";
import type { AxisComparison } from "@/lib/programmes/axis-comparison";

function comparison(axis: AxisComparison["axis"], shortLabel: string): AxisComparison {
  return {
    axis,
    shortLabel,
    label: shortLabel,
    poleA: "Pôle A",
    poleB: "Pôle B",
    rows: [
      {
        partySlug: "a",
        partyName: "Parti A",
        label: "A",
        color: null,
        electionTitle: "Élections européennes 2024",
        position: {
          value: 1,
          description: "Légèrement vers « Pôle B »",
          summary: "Résumé",
          sourceUrl: "https://example.org",
          sourceExcerpt: null,
        },
      },
      {
        partySlug: "b",
        partyName: "Parti B",
        label: "B",
        color: null,
        electionTitle: "Élections européennes 2024",
        position: null,
      },
    ],
  };
}

// jsdom does not implement scrolling.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe("PartyAxisComparison", () => {
  const comparisons = [
    comparison("ECONOMIC_ROLE", "Économie"),
    comparison("IMMIGRATION", "Immigration"),
    comparison("FOREIGN_AFFAIRS", "International"),
  ];

  it("suit le motif des onglets : flèches, Début et Fin, un seul onglet dans l'ordre de tabulation", () => {
    render(<PartyAxisComparison comparisons={comparisons} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    const [first, second, third] = tabs as [HTMLElement, HTMLElement, HTMLElement];

    expect(first).toHaveAttribute("tabindex", "0");
    expect(second).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(second).toHaveFocus();

    fireEvent.keyDown(second, { key: "End" });
    expect(third).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(third, { key: "ArrowRight" });
    expect(first).toHaveAttribute("aria-selected", "true");

    expect(screen.getAllByRole("tabpanel", { hidden: true })).toHaveLength(3);
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", first.id);
  });

  it("dit la position en toutes lettres et signale les partis sans position sourcée", () => {
    render(<PartyAxisComparison comparisons={comparisons} />);
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveTextContent("Parti A : Légèrement vers « Pôle B »");
    expect(panel).toHaveTextContent("Parti B : Non documenté avec une source");
  });
});
