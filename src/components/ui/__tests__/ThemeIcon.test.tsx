import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { THEME_CATEGORY_LABELS } from "@/config/labels";
import type { ThemeCategory } from "@/types";
import { THEME_LUCIDE_ICONS, ThemeIcon } from "../ThemeIcon";

const THEMES = Object.keys(THEME_CATEGORY_LABELS) as ThemeCategory[];

describe("ThemeIcon", () => {
  it("has a pictogram for every theme", () => {
    for (const theme of THEMES) {
      expect(THEME_LUCIDE_ICONS[theme], theme).toBeDefined();
    }
  });

  it("is decorative: the label next to it carries the meaning", () => {
    const { container } = render(<ThemeIcon theme="ECONOMIE_BUDGET" />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(container).toHaveTextContent("");
  });
});
