import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/data/factcheck-financial-context", () => ({ getPublicFinancialContext: vi.fn() }));
import { FinancialContextReferences } from "../FinancialContextBlock";
describe("HATVP documentary references", () => {
  it("renders nothing without human-selected references", () => {
    const { container } = render(<FinancialContextReferences references={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("names the subject and distinguishes publication year from the covered period", () => {
    render(
      <FinancialContextReferences
        references={[
          {
            subjectSlug: "subject",
            subjectName: "Personne concernée",
            topic: "REVENUS",
            declarationType: "INTERETS",
            publicationYear: 2025,
            periodStartYear: 2020,
            periodEndYear: 2024,
            sourceUrl: "https://www.hatvp.fr/pages_nominatives/personne",
          },
        ]}
      />
    );
    expect(screen.getByText(/Personne concernée · Revenus personnels/)).toBeInTheDocument();
    expect(screen.getByText(/publiée en 2025/)).toBeInTheDocument();
    expect(screen.getByText(/Période retenue : 2020 à 2024/)).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(/ne constituent pas une nouvelle vérification/)).toBeInTheDocument();
  });
});
