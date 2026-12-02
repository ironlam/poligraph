import { describe, expect, it } from "vitest";
import { buildCampaignCoverage, type CoverageCandidacy } from "../campaign-coverage";

function candidacy(overrides: Partial<CoverageCandidacy>): CoverageCandidacy {
  return {
    status: "DECLARE",
    politicianSlug: "personne",
    partySlug: null,
    partyName: null,
    partyLabel: null,
    measureCount: 0,
    ...overrides,
  };
}

describe("buildCampaignCoverage", () => {
  it("donne à chaque parti déclaré son état documenté, par ordre alphabétique", () => {
    const coverage = buildCampaignCoverage(
      [
        candidacy({ partySlug: "zeta", partyName: "Zêta", measureCount: 3 }),
        candidacy({ partySlug: "alpha", partyName: "Alpha", politicianSlug: "a" }),
        candidacy({ partySlug: "beta", partyName: "Bêta", politicianSlug: "b", measureCount: 12 }),
        candidacy({ partyLabel: "Mouvement sans fiche", politicianSlug: "m" }),
      ],
      [{ party: { slug: "zeta" }, election: { title: "Élections européennes 2024" } }]
    );

    expect(coverage.items.map((item) => [item.partyName, item.state, item.href])).toEqual([
      ["Alpha", "aucun", null],
      ["Bêta", "mesures", "/elections/presidentielle-2027/candidats/b"],
      ["Mouvement sans fiche", "aucun", null],
      ["Zêta", "programme", "/partis/zeta/programme"],
    ]);
    expect(coverage.counts).toEqual({ programme: 1, mesures: 1, en_cours: 0, aucun: 2 });
    expect(coverage.items[1]?.detail).toBe("12 mesures de la candidature");
  });

  it("ne déclare jamais absent un programme repéré mais pas encore dépouillé", () => {
    const coverage = buildCampaignCoverage(
      [
        candidacy({
          partySlug: "a",
          partyName: "A",
          politicianSlug: "a",
          programmeAbsence: "non_depouille",
        }),
        candidacy({
          partySlug: "b",
          partyName: "B",
          politicianSlug: "b",
          programmeAbsence: "aucun_programme",
        }),
        candidacy({ partySlug: "c", partyName: "C", politicianSlug: "c" }),
      ],
      []
    );
    expect(coverage.items.map((item) => [item.state, item.href, item.detail])).toEqual([
      [
        "en_cours",
        "/elections/presidentielle-2027/candidats/a",
        "Programme repéré, traitement en cours",
      ],
      ["aucun", null, "Aucun programme publié"],
      ["aucun", null, "Programme non trouvé ou pas encore traité"],
    ]);
  });

  it("ignore les candidatures retirées, pressenties ou sans parti", () => {
    const coverage = buildCampaignCoverage(
      [
        candidacy({ status: "RETIRE", partySlug: "x", partyName: "X" }),
        candidacy({ status: "PRESSENTI", partySlug: "y", partyName: "Y" }),
        candidacy({}),
      ],
      []
    );
    expect(coverage.items).toEqual([]);
  });

  it("garde la candidature la mieux documentée quand un parti en porte plusieurs", () => {
    const coverage = buildCampaignCoverage(
      [
        candidacy({ partySlug: "p", partyName: "P", politicianSlug: "un" }),
        candidacy({ partySlug: "p", partyName: "P", politicianSlug: "deux", measureCount: 4 }),
      ],
      []
    );
    expect(coverage.items).toHaveLength(1);
    expect(coverage.items[0]?.href).toBe("/elections/presidentielle-2027/candidats/deux");
  });
});
