import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DeclarationMetrics } from "@/components/declarations/DeclarationMetrics";
import userEvent from "@testing-library/user-event";
import { GLOSSARY } from "@/config/glossary";
import type { ComponentProps } from "react";

// DeclarationMetrics renders InfoTooltip (Radix Tooltip), which needs a provider.
function renderMetrics(props: ComponentProps<typeof DeclarationMetrics>) {
  return render(
    <TooltipProvider>
      <DeclarationMetrics {...props} />
    </TooltipProvider>
  );
}

describe("DeclarationMetrics", () => {
  it("renames the portfolio tile and never calls it a total portfolio", () => {
    renderMetrics({
      totalPortfolioValue: 617000,
      totalCompanies: 1,
      latestAnnualIncome: 124000,
      electoralMandatesCount: 1,
      directorshipsCount: 1,
    });
    expect(screen.getByText("Participations financières déclarées")).toBeInTheDocument();
    expect(screen.queryByText("Portefeuille total")).toBeNull();
  });

  it("shows separate 'Mandats électifs déclarés' and 'Fonctions de direction déclarées' tiles", () => {
    renderMetrics({
      totalPortfolioValue: 617000,
      totalCompanies: 1,
      latestAnnualIncome: 124000,
      electoralMandatesCount: 2,
      directorshipsCount: 1,
    });
    const mandats = screen.getByText("Mandats électifs déclarés").closest("div")?.parentElement;
    expect(mandats).toHaveTextContent("2");
    const dir = screen.getByText("Fonctions de direction déclarées").closest("div")?.parentElement;
    expect(dir).toHaveTextContent("1");
    expect(screen.queryByText("Mandats et fonctions de direction")).toBeNull();
  });
});

describe("HATVP section availability", () => {
  it("opens a distinct definition for each counter", async () => {
    const user = userEvent.setup();
    renderMetrics({ ...baseProps, directorshipsCount: 18 });
    for (let i = 0; i < 4; i++) await user.tab();
    expect(await screen.findAllByText(GLOSSARY.mandatsElectifsDeclares)).not.toHaveLength(0);
    await user.keyboard("{Escape}");
    await user.tab();
    expect(await screen.findAllByText(GLOSSARY.fonctionsDirectionDeclarees)).not.toHaveLength(0);
  });

  const baseProps = {
    totalPortfolioValue: null,
    totalCompanies: 0,
    latestAnnualIncome: null,
    electoralMandatesCount: 0,
    directorshipsCount: 0,
  };

  it("does not turn legacy empty lists into a claim of absence", () => {
    renderMetrics(baseProps);
    expect(screen.getAllByText("Indisponible")).toHaveLength(2);
    expect(screen.queryByText("Néant déclaré")).toBeNull();
  });

  it("distinguishes explicit Néant from unavailable data", () => {
    renderMetrics({
      ...baseProps,
      electoralMandatesStatus: "none",
      directorshipsStatus: "unavailable",
    });
    const mandats = screen.getByText("Mandats électifs déclarés").closest("div")?.parentElement;
    expect(mandats).toHaveTextContent("Néant déclaré");
    const dir = screen.getByText("Fonctions de direction déclarées").closest("div")?.parentElement;
    expect(dir).toHaveTextContent("Indisponible");
  });

  it("keeps populated legacy counts and gives each help button a readable name", () => {
    renderMetrics({ ...baseProps, directorshipsCount: 18 });
    expect(screen.getByText("18")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Aide : Mandats électifs déclarés" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Aide : Fonctions de direction déclarées" })
    ).toBeInTheDocument();
  });
});
