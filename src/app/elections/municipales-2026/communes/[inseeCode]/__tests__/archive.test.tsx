import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCommune: vi.fn(),
  getAnnulation: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/data/municipales", () => ({
  getCommune: mocks.getCommune,
  getCommuneHistorique2020: vi.fn(async () => null),
  getCommuneHistorique2014: vi.fn(async () => null),
}));
vi.mock("@/lib/data/territoire-annulation", () => ({
  getCommuneElectionAnnulee: mocks.getAnnulation,
}));

import CommuneDetailPage from "../page";

const ballot = {
  id: "31557",
  name: "Tournefeuille",
  departmentCode: "31",
  population: 30168,
  totalSeats: 39,
  round1Date: new Date("2026-03-15"),
  round2Date: new Date("2026-03-22"),
  hasResults: true,
  hasT2Results: true,
  participation: {
    round: 2,
    registeredVoters: 22252,
    participationRate: 58.09,
    actualVoters: 12927,
  },
  stats: { listCount: 1, candidateCount: 1, femaleRate: 1, nationalPoliticiansCount: 0 },
  incumbentMaire: null,
  lists: [
    {
      name: "Tournefeuille au coeur",
      nuance: null,
      candidateCount: 1,
      femaleCount: 1,
      teteDeListe: { candidateName: "Frédéric PARRE", politician: null },
      members: [
        {
          id: "c2",
          candidateName: "Sophie VALCKE",
          listPosition: 2,
          politician: null,
          candidate: { gender: "F" },
        },
      ],
      round1Pct: 34.52,
      round1Votes: 4396,
      round1Qualified: true,
      round2Pct: 50,
      round2Votes: 6262,
      isElected: true,
    },
  ],
};

describe("archive d'une élection municipale annulée", () => {
  it("affiche le nom officiel dans les deux blocs et les résultats historiques sans faux maire sortant", async () => {
    mocks.getCommune.mockResolvedValue(ballot);
    mocks.getAnnulation.mockResolvedValue({
      electionLabel: "Municipales 2026",
      juridiction: "Tribunal administratif de Toulouse",
      decisionDate: "2026-09-22",
      definitive: true,
      partielle: "2026-12-06",
      source: { label: "Préfecture", url: "https://www.haute-garonne.gouv.fr/" },
    });
    const { container } = render(
      await CommuneDetailPage({ params: Promise.resolve({ inseeCode: "31557" }) })
    );

    expect(screen.getByText("Élection annulée")).toBeTruthy();
    expect(screen.getAllByText(/Tête de liste : Frédéric PARRE/)).toHaveLength(2);
    expect(screen.queryByText(/Maire sortant/)).toBeNull();
    expect(screen.queryByText(/Battu/)).toBeNull();
    expect(screen.queryByText(/Tête de liste : Sophie VALCKE/)).toBeNull();
    expect(screen.getAllByText(/6\s262\s*voix/)).toHaveLength(2);
    expect(container.querySelector('a[href*="/politiques/frederic-parre"]')).toBeNull();
    expect(
      container.querySelector('a[href*="/territoires/communes/tournefeuille-31557"]')
    ).not.toBeNull();
  });
});
