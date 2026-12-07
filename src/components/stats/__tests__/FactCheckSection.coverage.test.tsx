import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { FactCheckSection } from "../FactCheckSection";

const empty = { vrai: 0, trompeur: 0, faux: 0, inverifiable: 0 };

describe("FactCheckSection, rédactions suivies", () => {
  it("liste chaque rédaction avec sa dernière vérification, et dit laquelle n'envoie plus rien", () => {
    render(
      <FactCheckSection
        total={3}
        groups={{ ...empty, faux: 3 }}
        bySource={[{ source: "TF1 Info", count: 3 }]}
        sourceCoverage={[
          {
            source: "TF1 Info",
            count: 3,
            lastItemAt: "2026-12-02T10:00:00.000Z",
            daysSilent: 5,
            silent: false,
          },
          {
            source: "Le Monde",
            count: 78,
            lastItemAt: "2020-10-29T10:00:00.000Z",
            daysSilent: 2230,
            silent: true,
          },
          { source: "RTBF", count: 0, lastItemAt: null, daysSilent: null, silent: true },
        ]}
        topVraiSharePoliticians={[]}
        topFauxSharePoliticians={[]}
        topVraiShareParties={[]}
        topFauxShareParties={[]}
        partiesByVolume={[]}
      />
    );

    expect(screen.getByText("Dernière le 2 déc. 2026")).toBeInTheDocument();
    expect(
      screen.getByText("Dernière le 29 oct. 2020, aucune depuis plus de 30 jours")
    ).toBeInTheDocument();
    expect(screen.getByText("Aucune vérification publiée")).toBeInTheDocument();
  });
});
