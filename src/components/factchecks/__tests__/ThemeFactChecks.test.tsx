import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/data/factcheck-theme", () => ({ getThemeFactChecks: vi.fn() }));

import { FactCheckThemeBridgeLoader } from "@/components/elections/FactCheckThemeBridgeLoader";
import { getThemeFactChecks } from "@/lib/data/factcheck-theme";
import { ThemeFactChecks } from "../ThemeFactChecks";

const mockGet = vi.mocked(getThemeFactChecks);

const item = (n: number) => ({
  slug: `fc-${n}`,
  claimText: `Déclaration ${n}`,
  claimant: "Anne Durand",
  verdictRating: "FALSE" as const,
  source: "AFP Factuel",
  publishedAt: new Date("2026-11-20T00:00:00Z"),
  mentions: [{ isClaimant: true, politician: { slug: "anne-durand", fullName: "Anne Durand" } }],
});

const data = (total: number) => ({ total, items: [item(1), item(2), item(3)].slice(0, total) });

describe("ThemeFactChecks", () => {
  it("liste les fact-checks, rappelle ce que la liste mesure et mène à la rubrique", () => {
    render(
      <ThemeFactChecks
        id="fact-checks"
        title="Déclarations vérifiées"
        intro="Intro"
        data={data(3)}
      />
    );
    expect(screen.getByRole("heading", { level: 2, name: "Déclarations vérifiées" })).toBeVisible();
    expect(screen.getByRole("link", { name: /Déclaration 1/ })).toHaveAttribute(
      "href",
      "/factchecks/fc-1"
    );
    expect(screen.getByText(/ne mesure pas la fiabilité/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Tous les fact-checks/ })).toHaveAttribute(
      "href",
      "/factchecks"
    );
  });

  it("ne rend rien sans fact-check", () => {
    const { container } = render(
      <ThemeFactChecks
        id="fact-checks"
        title="Titre"
        intro="Intro"
        data={{ total: 0, items: [] }}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("FactCheckThemeBridgeLoader", () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it("affiche le bloc pour un thème qui existe au Parlement, à partir de trois fact-checks", async () => {
    mockGet.mockResolvedValue(data(3));
    render(await FactCheckThemeBridgeLoader({ theme: "SANTE" }));
    expect(mockGet).toHaveBeenCalledWith("SANTE", "candidates");
    expect(screen.getByRole("heading", { name: /thème « Santé »/ })).toBeVisible();
    expect(screen.queryByText(/plus large/)).not.toBeInTheDocument();
  });

  it("signale la catégorie plus large pour un sujet replié", async () => {
    mockGet.mockResolvedValue(data(3));
    render(await FactCheckThemeBridgeLoader({ theme: "RETRAITES" }));
    expect(mockGet).toHaveBeenCalledWith("SOCIAL_TRAVAIL", "candidates");
    expect(screen.getByText(/plus large que le sujet de cette page/)).toBeInTheDocument();
  });

  it("ne rend rien sous le seuil, sans équivalent parlementaire ou si la lecture échoue", async () => {
    mockGet.mockResolvedValue(data(2));
    expect(await FactCheckThemeBridgeLoader({ theme: "SANTE" })).toBeNull();
    expect(await FactCheckThemeBridgeLoader({ theme: "SOCIETE_DROITS_LIBERTES" })).toBeNull();
    mockGet.mockRejectedValue(new Error("pool"));
    expect(await FactCheckThemeBridgeLoader({ theme: "SANTE" })).toBeNull();
  });
});
