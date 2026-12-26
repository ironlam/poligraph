import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeasureReaderGuides } from "./MeasureReaderGuides";

vi.mock("@/lib/umami", () => ({ trackUmami: vi.fn() }));
import { trackUmami } from "@/lib/umami";

type Entries = Array<{ isIntersecting: boolean; intersectionRatio: number }>;
let trigger: (entries: Entries) => void = () => {};

function guide(n: number) {
  return {
    slug: `repere-${n}`,
    label: `Repère ${n}`,
    definition: `Définition du repère ${n}.`,
    sourceUrl: `https://www.service-public.fr/${n}`,
    sourceLabel: `Fiche ${n}`,
    sourcePublisher: "Service-Public",
    reviewedAt: new Date("2026-08-31T00:00:00Z"),
  };
}

beforeEach(() => {
  vi.mocked(trackUmami).mockClear();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: Entries) => void) {
        trigger = callback;
      }
      observe() {}
      disconnect() {}
    }
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("MeasureReaderGuides", () => {
  it("ne rend rien sans repère", () => {
    const { container } = render(<MeasureReaderGuides guides={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("garde deux repères visibles et replie les suivants sans les retirer de la page", () => {
    render(<MeasureReaderGuides guides={[1, 2, 3, 4].map(guide)} />);
    expect(screen.getByText("Définition du repère 2.").closest("details")).toBeNull();
    const folded = screen.getByText("Définition du repère 3.").closest("details");
    expect(folded).not.toBeNull();
    expect(folded).not.toHaveAttribute("open");
    expect(screen.getByText("Afficher 2 autres repères")).toBeInTheDocument();
  });

  it("n'ajoute aucun repli jusqu'à deux repères", () => {
    render(<MeasureReaderGuides guides={[1, 2].map(guide)} />);
    expect(screen.queryByText(/^Afficher/)).not.toBeInTheDocument();
  });

  it("signale la vue du bloc quand son titre devient visible", () => {
    render(<MeasureReaderGuides guides={[guide(1)]} />);
    expect(trackUmami).not.toHaveBeenCalled();
    trigger([{ isIntersecting: true, intersectionRatio: 1 }]);
    expect(trackUmami).toHaveBeenCalledWith("reader_guides_view", { placement: "fiche-mesure" });
  });

  it("identifie le repère ouvert dans l'événement de clic", () => {
    render(<MeasureReaderGuides guides={[guide(1)]} />);
    const link = screen.getByRole("link", { name: "Repère 1" });
    expect(link).toHaveAttribute("data-umami-event", "reader_guide_click");
    expect(link).toHaveAttribute("data-umami-event-guide", "repere-1");
  });
});
