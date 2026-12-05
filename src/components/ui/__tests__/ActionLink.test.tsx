import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ActionLink } from "@/components/ui/ActionLink";

describe("ActionLink", () => {
  it("se lit comme un lien au repos : couleur de lien, soulignement et flèche", () => {
    const { container } = render(<ActionLink href="/parlement/votes/x">Le scrutin</ActionLink>);
    const link = screen.getByRole("link", { name: "Le scrutin" });
    expect(link).toHaveAttribute("href", "/parlement/votes/x");
    expect(link).toHaveClass("text-link", "min-h-11");
    expect(screen.getByText("Le scrutin")).toHaveClass("underline");
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("garde un contour de focus et accepte une marge", () => {
    render(
      <ActionLink href="/a" className="mt-3">
        Suite
      </ActionLink>
    );
    const link = screen.getByRole("link");
    expect(link.className).toMatch(/focus-visible:outline-2/);
    expect(link).toHaveClass("mt-3");
  });
});
