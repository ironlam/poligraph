import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SupportAppeal } from "./SupportAppeal";

vi.mock("@/lib/umami", () => ({ trackUmami: vi.fn() }));
import { trackUmami } from "@/lib/umami";

type ObserverCallback = (
  entries: Array<{ isIntersecting: boolean; intersectionRatio: number }>
) => void;

let trigger: ObserverCallback = () => {};
const disconnect = vi.fn();

beforeEach(() => {
  vi.mocked(trackUmami).mockClear();
  disconnect.mockClear();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: ObserverCallback) {
        trigger = callback;
      }
      observe() {}
      disconnect = disconnect;
    }
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SupportAppeal", () => {
  it("rend le lien Tipeee avec les attributs Umami de clic et d'emplacement", () => {
    render(<SupportAppeal placement="fiche-candidat" />);
    const link = screen.getByRole("link", { name: /soutenir sur tipeee/i });
    expect(link).toHaveAttribute("href", "https://fr.tipeee.com/poligraph");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("data-umami-event", "support_appeal_click");
    expect(link).toHaveAttribute("data-umami-event-placement", "fiche-candidat");
    expect(link).toHaveAttribute("data-umami-event-target", "tipeee");
  });

  it("renvoie vers la page Soutenir", () => {
    render(<SupportAppeal placement="candidats" />);
    const link = screen.getByRole("link", { name: /toutes les façons de soutenir/i });
    expect(link).toHaveAttribute("href", "/soutenir");
    expect(link).toHaveAttribute("data-umami-event-target", "soutenir");
  });

  it("renvoie vers la page d'abonnement Substack", () => {
    render(<SupportAppeal placement="fiche-mesure" />);
    const link = screen.getByRole("link", { name: /recevoir la lettre poligraph/i });
    expect(link).toHaveAttribute("href", "https://poligraph.substack.com/subscribe");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("data-umami-event-placement", "fiche-mesure");
    expect(link).toHaveAttribute("data-umami-event-target", "substack");
  });

  it("nomme la région par son titre, sans citer de candidat", () => {
    render(<SupportAppeal placement="fiche-mesure" />);
    expect(
      screen.getByRole("complementary", { name: /gratuit et sans publicité/i })
    ).toBeInTheDocument();
  });

  it("envoie support_appeal_view une seule fois, quand le bloc devient visible", () => {
    render(<SupportAppeal placement="candidats" />);
    expect(trackUmami).not.toHaveBeenCalled();
    trigger([{ isIntersecting: false, intersectionRatio: 0 }]);
    expect(trackUmami).not.toHaveBeenCalled();
    // Barely on screen: not a view yet.
    trigger([{ isIntersecting: true, intersectionRatio: 0.1 }]);
    expect(trackUmami).not.toHaveBeenCalled();
    expect(disconnect).not.toHaveBeenCalled();
    trigger([{ isIntersecting: true, intersectionRatio: 0.6 }]);
    expect(trackUmami).toHaveBeenCalledTimes(1);
    expect(trackUmami).toHaveBeenCalledWith("support_appeal_view", { placement: "candidats" });
    expect(disconnect).toHaveBeenCalled();
  });
});
