import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ParlementActivite } from "@/components/parlement/ParlementActivite";

const base = {
  totalScrutins: 15605,
  totalDossiers: 2545,
  lastDate: new Date("2026-12-18T12:00:00Z"),
};

describe("ParlementActivite", () => {
  it("donne les chiffres et la date du dernier scrutin", () => {
    render(<ParlementActivite {...base} period={null} />);
    expect(screen.getByText("15 605")).toBeInTheDocument();
    expect(screen.getByText("2 545")).toBeInTheDocument();
    expect(screen.getByText("18 déc. 2026")).toBeInTheDocument();
  });

  it("ne répète pas la date quand les votes marquent seulement une pause", () => {
    render(
      <ParlementActivite
        {...base}
        period={{ type: "recess", message: "Aucun scrutin enregistré depuis le 18 décembre 2026." }}
      />
    );
    expect(screen.queryByText(/Aucun scrutin enregistré/)).not.toBeInTheDocument();
  });

  it("signale une dissolution", () => {
    render(
      <ParlementActivite
        {...base}
        period={{ type: "dissolution", message: "L'Assemblée nationale est dissoute." }}
      />
    );
    expect(screen.getByText("L'Assemblée nationale est dissoute.")).toBeInTheDocument();
  });
});
