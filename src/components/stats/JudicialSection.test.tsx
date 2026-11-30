import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JudicialSection } from "./JudicialSection";

const PROPS = {
  maturityCounts: {
    CONDAMNATION: 1,
    PROCEDURE_VALIDEE: 1,
    ENQUETE: 0,
    INSTRUCTION_CLOSE: 0,
    CLOSE_SANS_CONDAMNATION: 0,
  },
  uniqueCondamnes: 1,
  uniqueMisEnCause: 1,
  byStatus: [],
  byCategory: [],
  critiqueByCategory: [
    {
      category: "CORRUPTION" as const,
      label: "Corruption",
      total: 1,
      parties: [{ name: "Parti test", count: 1, color: null, slug: null }],
    },
  ],
  hemicycleGroups: [],
  victimStats: { totalAffairs: 0, totalPoliticians: 0, ongoingProcedures: 0 },
};

const flat = (text: string | null) => (text ?? "").replace(/\s+/g, " ");

describe("JudicialSection, probité", () => {
  it("distingue l'instruction close des issues favorables et des condamnations", () => {
    render(
      <JudicialSection
        {...PROPS}
        byStatus={[
          { status: "INSTRUCTION_CLOTUREE_SANS_MISE_EN_EXAMEN", count: 1 },
          { status: "RELAXE", count: 2 },
          { status: "NON_LIEU", count: 3 },
          { status: "ACQUITTEMENT", count: 4 },
          { status: "CONDAMNATION_DEFINITIVE", count: 5 },
          { status: "ENQUETE_PRELIMINAIRE", count: 6 },
        ]}
      />
    );
    const chart = screen.getByRole("img", { name: "Répartition des affaires par statut" });
    const colorOf = (label: RegExp) => {
      const row = [...chart.querySelectorAll("span")].find((el) => label.test(el.textContent ?? ""))
        ?.parentElement?.parentElement;
      return row?.querySelector<HTMLElement>("[style]")?.style.backgroundColor;
    };
    expect(colorOf(/Instruction clôturée/)).toBe("rgb(51, 65, 85)");
    for (const label of [/Relaxe/, /Non-lieu/, /Acquittement/]) {
      expect(colorOf(label)).toBe("rgb(107, 114, 128)");
    }
    expect(colorOf(/Condamnation définitive/)).toBe("rgb(37, 99, 235)");
    expect(colorOf(/Enquête préliminaire/)).toBe("rgb(217, 119, 6)");
  });

  it("sous-titre et encadré fondés sur la catégorie", () => {
    const { container } = render(<JudicialSection {...PROPS} />);
    const text = flat(container.textContent);
    expect(text).toContain(
      "Condamnations et procédures validées par un juge, en implication directe, par catégorie et par parti actuel de l'élu (pas celui de l'époque des faits)."
    );
    expect(text).toContain(
      "Les « atteintes à la probité » regroupent la corruption, le trafic d'influence, la prise illégale d'intérêts, le favoritisme, le détournement de fonds publics, les emplois fictifs et les conflits d'intérêts. Le financement illégal de campagne ou de parti et l'incitation à la haine n'en font pas partie."
    );
    expect(text).toContain("Élus condamnés");
    expect(text).not.toContain("financement illégal, trafic");
    expect(text).not.toContain("emplois fictifs, financement illégal");
  });
});
