import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SpeakingTimeBlock } from "../SpeakingTimeBlock";

const data = {
  label: "ATTAL Gabriel",
  months: [
    { month: "2025-11", seconds: 3600 },
    { month: "2025-12", seconds: 8040 },
  ],
  latest: {
    month: "2025-12",
    seconds: 8040,
    services: [
      { key: "France Inter", seconds: 5000 },
      { key: "TF1", seconds: 3040 },
    ],
    otherServices: { count: 0, seconds: 0 },
    programTypes: [{ key: "MAG", seconds: 8040 }],
  },
  source: { title: "TP", url: "https://static.data.gouv.fr/x.csv", publishedAt: "2026-03-28" },
};

describe("SpeakingTimeBlock", () => {
  it("montre d'emblée le total, son mois et la moyenne", () => {
    render(<SpeakingTimeBlock data={data} />);
    const total = screen.getAllByText("2 h 14")[0]!;
    expect(total.closest("details")).toBeNull();
    expect(screen.getByText("en décembre 2025")).toBeInTheDocument();
    expect(screen.getByText(/Moyenne sur 2 mois : 1 h 37 par mois/)).toBeInTheDocument();
  });

  it("replie le détail sans le retirer du HTML", () => {
    const { container } = render(<SpeakingTimeBlock data={data} />);
    const details = container.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(within(details).getByText("France Inter")).toBeInTheDocument();
    expect(within(details).getByRole("table")).toBeInTheDocument();
    expect(within(details).getByText(/ATTAL Gabriel/)).toBeInTheDocument();
  });

  it("cite la source et la méthode", () => {
    render(<SpeakingTimeBlock data={data} />);
    expect(screen.getByRole("link", { name: /Source du 28 mars 2026/ })).toHaveAttribute(
      "href",
      "https://static.data.gouv.fr/x.csv"
    );
    expect(screen.getByRole("link", { name: "méthode" })).toHaveAttribute(
      "href",
      "/methodologie/temps-de-parole"
    );
  });
});
