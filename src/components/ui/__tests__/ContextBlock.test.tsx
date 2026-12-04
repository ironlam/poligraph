import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { BookMarked } from "lucide-react";
import { ContextBlock } from "../ContextBlock";

describe("ContextBlock", () => {
  it("is a region named by its title", () => {
    render(
      <ContextBlock icon={BookMarked} title="Impôts de production" titleId="repere">
        <p>Définition</p>
      </ContextBlock>
    );
    const region = screen.getByRole("region", { name: "Impôts de production" });
    expect(region).toHaveTextContent("Définition");
    expect(screen.getByRole("heading", { level: 2 })).toHaveAttribute("id", "repere");
  });
});
