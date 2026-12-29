import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { Logo } from "./Logo";

describe("Logo", () => {
  it("draws both theme marks inline, decorative, with no file request", () => {
    const { container } = render(<Logo />);
    expect(container.querySelectorAll("img")).toHaveLength(0);
    const marks = container.querySelectorAll("svg");
    expect(marks).toHaveLength(2);
    marks.forEach((svg) => {
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg).toHaveAttribute("focusable", "false");
    });
    expect(marks[0]!.getAttribute("class")).toContain("dark:hidden");
    expect(marks[1]!.getAttribute("class")).toContain("dark:block");
  });

  it("exposes no accessible name of its own", () => {
    render(<Logo />);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("renders a decorative wordmark only when asked", () => {
    const { rerender } = render(<Logo />);
    expect(screen.queryByText("Poligraph")).toBeNull();
    rerender(<Logo withWordmark />);
    const wordmark = screen.getByText("Poligraph");
    expect(wordmark).toHaveAttribute("aria-hidden", "true");
  });
});
