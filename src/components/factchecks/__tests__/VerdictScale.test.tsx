import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  CorpusBar,
  ScaleFilter,
  ScaleRule,
  VerdictStamp,
} from "@/components/factchecks/VerdictScale";

describe("VerdictStamp", () => {
  it("affiche la note exacte de la rédaction, pas le nom du cran", () => {
    render(<VerdictStamp rating="HALF_TRUE" />);
    expect(screen.getByText("Partiellement vrai")).toBeInTheDocument();
    expect(screen.queryByText("Mitigé")).toBeNull();
  });
});

describe("ScaleRule", () => {
  it("est une image nommée par sa position", () => {
    render(<ScaleRule rating="TRUE" />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain(
      "cinquième position sur cinq"
    );
  });

  it("montre les libellés des crans en grand format seulement", () => {
    const { rerender } = render(<ScaleRule rating="FALSE" />);
    expect(screen.queryByText("Plutôt faux")).toBeNull();
    rerender(<ScaleRule rating="FALSE" size="large" />);
    expect(screen.getByText("Plutôt faux")).toBeInTheDocument();
  });
});

describe("ScaleFilter", () => {
  const counts = { FALSE: 4, MOSTLY_FALSE: 2, HALF_TRUE: 1, MISLEADING: 2, UNVERIFIABLE: 3 };
  const hrefFor = (v: string | undefined) => (v ? `/factchecks?verdict=${v}` : "/factchecks");

  it("additionne le groupe trompeur sous Mitigé et sort Invérifiable de l'échelle", () => {
    render(<ScaleFilter counts={counts} active={undefined} hrefFor={hrefFor} />);
    const mitige = screen.getByRole("link", { name: /Mitigé/ });
    expect(mitige).toHaveAttribute("href", "/factchecks?verdict=trompeur");
    expect(mitige.textContent).toContain("3");
    expect(screen.getByRole("link", { name: /Invérifiable/ })).toHaveAttribute(
      "href",
      "/factchecks?verdict=UNVERIFIABLE"
    );
  });

  it("dit ce que contient Mitigé", () => {
    render(<ScaleFilter counts={counts} active={undefined} hrefFor={hrefFor} />);
    expect(
      screen.getByText("Mitigé regroupe partiellement vrai, trompeur et hors contexte.")
    ).toBeInTheDocument();
  });

  it("marque le cran actif et le retire au clic suivant", () => {
    render(<ScaleFilter counts={counts} active="FALSE" hrefFor={hrefFor} />);
    const faux = screen.getByRole("link", { name: /^Faux/ });
    expect(faux).toHaveAttribute("aria-current", "true");
    expect(faux).toHaveAttribute("href", "/factchecks");
  });
});

describe("CorpusBar", () => {
  it("décrit toute la répartition dans son nom accessible", () => {
    render(<CorpusBar breakdown={{ faux: 563, trompeur: 133, vrai: 225, inverifiable: 117 }} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "Répartition des 1\u202f038 vérifications : faux, plutôt faux 563, mitigé 133, vrai, plutôt vrai 225, invérifiable 117"
    );
  });
});
