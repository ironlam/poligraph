import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AffairProcedureStatus } from "../AffairProcedureStatus";

describe("statut administratif attribué à la bonne personne", () => {
  it.each(["MENTIONED_ONLY", "INDIRECT", "VICTIM", "PLAINTIFF"] as const)(
    "%s : pas de badge de condamnation personnel",
    (involvement) => {
      render(<AffairProcedureStatus status="CONDAMNATION_EN_APPEL" involvement={involvement} />);
      expect(screen.queryByText("Condamnation en appel", { exact: true })).not.toBeInTheDocument();
      expect(
        screen.getByText("Statut du dossier (tiers) : Condamnation en appel")
      ).toBeInTheDocument();
      expect(
        screen.getByText("Aucun statut judiciaire personnel attribué à cette personnalité.")
      ).toBeInTheDocument();
    }
  );

  it("DIRECT : conserve le badge de la condamnation personnelle", () => {
    render(<AffairProcedureStatus status="CONDAMNATION_EN_APPEL" involvement="DIRECT" />);
    expect(screen.getByText("Condamnation en appel", { exact: true })).toBeInTheDocument();
    expect(screen.queryByText(/Statut du dossier \(tiers\)/)).not.toBeInTheDocument();
  });
});
