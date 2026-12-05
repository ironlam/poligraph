import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Folders } from "lucide-react";
import { ChapterHeading } from "../ChapterHeading";

describe("ChapterHeading", () => {
  it("numbers a chapter and keeps the number out of the heading name", () => {
    render(<ChapterHeading n={2} id="au-parlement" title="Au Parlement" />);
    const heading = screen.getByRole("heading", { level: 2, name: "Au Parlement" });
    expect(heading).toHaveAttribute("id", "au-parlement");
    expect(screen.getByText("2")).toHaveAttribute("aria-hidden", "true");
  });

  it("shows a decorative icon in place of the number", () => {
    const { container } = render(
      <ChapterHeading icon={Folders} id="dossiers" title="Dossiers communs" />
    );
    expect(screen.getByRole("heading", { name: "Dossiers communs" })).toBeInTheDocument();
    expect(container.querySelector("svg")?.closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("renders an h3 without the rule in a card", () => {
    const { container } = render(<ChapterHeading as="h3" size="sm" icon={Folders} title="Bloc" />);
    expect(screen.getByRole("heading", { level: 3, name: "Bloc" })).toBeInTheDocument();
    // Disc only: the red-then-grey rule is for full-width section headings.
    expect(container.querySelectorAll("[aria-hidden='true']")).toHaveLength(2);
  });
});
