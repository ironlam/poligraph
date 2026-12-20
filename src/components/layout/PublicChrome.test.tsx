import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const pathname = vi.hoisted(() => ({ current: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

import { PublicChrome } from "./PublicChrome";

function renderAt(path: string) {
  pathname.current = path;
  return render(
    <PublicChrome>
      <header>En-tête public</header>
    </PublicChrome>
  );
}

describe("PublicChrome", () => {
  it.each(["/", "/affaires/condamnations", "/politiques/une-fiche", "/recherche"])(
    "garde l'en-tête public sur %s",
    (path) => {
      renderAt(path);
      expect(screen.getByText("En-tête public")).toBeInTheDocument();
    }
  );

  it.each(["/admin", "/admin/login", "/admin/affaires/echeances"])(
    "le retire de l'admin, qui a son propre layout (%s)",
    (path) => {
      const { container } = renderAt(path);
      expect(container).toBeEmptyDOMElement();
    }
  );
});
