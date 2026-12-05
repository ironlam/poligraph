import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/data/politician-candidacy", () => ({ getPresidentialElectionId: vi.fn() }));

import type { BudgetDecision } from "@/lib/data/budget";
import { buildBudgetCandidates } from "@/lib/data/budget-candidates";

const decision: BudgetDecision = {
  id: "s1",
  slug: "s1",
  title: "la première partie du projet de loi de finances pour 2027 (première lecture).",
  texte: "PLF",
  etape: "PARTIE_1",
  chamber: "AN",
  votingDate: new Date("2026-11-04T00:00:00Z"),
  result: "REJECTED",
  votesFor: 0,
  votesAgainst: 458,
  votesAbstain: 2,
  sourceUrl: null,
};

function candidacy(id: string, firstName: string, lastName: string) {
  return {
    id,
    candidateName: `${firstName} ${lastName}`,
    partyLabel: null,
    party: { shortName: "PX", name: "Parti X" },
    politician: { id: `p-${id}`, slug: `${firstName}-${lastName}`.toLowerCase(), lastName },
  };
}

const deputyMandate = (politicianId: string) => ({
  politicianId,
  type: "DEPUTE",
  startDate: new Date("2024-07-08T00:00:00Z"),
  endDate: null,
});

describe("buildBudgetCandidates", () => {
  const candidacies = [
    candidacy("c1", "Zoé", "Martin"),
    candidacy("c2", "Anne", "Durand"),
    candidacy("c3", "Paul", "Bernard"),
    candidacy("c4", "Léa", "Adam"),
  ];

  const result = buildBudgetCandidates({
    candidacies,
    decisions: [decision],
    votes: [{ politicianId: "p-c1", scrutinId: "s1", position: "CONTRE" }],
    mandates: [deputyMandate("p-c1"), deputyMandate("p-c2")],
    measureCounts: new Map([
      ["c2", 12],
      ["c3", 4],
    ]),
  });

  it("range les candidatures par nom de famille et écarte celles qui n'ont ni vote ni mesure", () => {
    expect(result.map((c) => c.name)).toEqual(["Paul Bernard", "Anne Durand", "Zoé Martin"]);
  });

  it("donne le vote enregistré, et l'absence de vote enregistré pour qui siégeait", () => {
    const martin = result.find((c) => c.candidacyId === "c1");
    const durand = result.find((c) => c.candidacyId === "c2");
    expect(martin?.votes.map((v) => v.position)).toEqual(["CONTRE"]);
    expect(durand?.votes.map((v) => v.position)).toEqual([null]);
  });

  it("ne prête aucun vote à une candidature sans mandat parlementaire", () => {
    const bernard = result.find((c) => c.candidacyId === "c3");
    expect(bernard?.votes).toEqual([]);
    expect(bernard?.measureCount).toBe(4);
  });

  it("reprend le libellé de parti de la candidature, sinon le sigle du parti", () => {
    expect(result[0]?.partyLabel).toBe("PX");
  });
});
