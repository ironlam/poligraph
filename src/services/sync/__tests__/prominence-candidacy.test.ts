import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  politicians: vi.fn(),
  candidacies: vi.fn(),
  executeRaw: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    politician: { findMany: h.politicians },
    candidacy: { findMany: h.candidacies },
    pressArticleMention: { groupBy: vi.fn(async () => []) },
    affair: { groupBy: vi.fn(async () => []) },
    $executeRaw: h.executeRaw,
  },
}));
vi.mock("@/lib/elections/election-id", () => ({ getElectionIdBySlug: async () => "e-2027" }));

import { recalculateProminence } from "../prominence";
import { CANDIDACY_CONFIG } from "@/config/prominence";

const person = (id: string) => ({
  id,
  mandates: [],
  partyHistory: [],
  _count: { votes: 0, pressMentions: 0, factCheckMentions: 0 },
});

describe("recalculateProminence", () => {
  it("ajoute le bonus aux candidats déclarés à la présidentielle 2027", async () => {
    h.politicians.mockResolvedValueOnce([person("candidat"), person("autre")]);
    h.candidacies.mockResolvedValueOnce([{ politicianId: "candidat" }]);
    h.executeRaw.mockResolvedValueOnce(1);

    const stats = await recalculateProminence();

    expect(stats.maxScore).toBe(CANDIDACY_CONFIG.presidentialDeclaredBonus);
    const where = h.candidacies.mock.calls[0]![0].where;
    expect(where.status).toEqual({ in: ["DECLARE", "OFFICIAL"] });
    expect(where.electionId).toBe("e-2027");
  });

  it("n'écrit que les scores qui changent et compte les lignes réellement écrites", async () => {
    h.politicians.mockResolvedValueOnce([person("a"), person("b")]);
    h.candidacies.mockResolvedValueOnce([]);
    h.executeRaw.mockResolvedValueOnce(0);

    const stats = await recalculateProminence();

    const sql = h.executeRaw.mock.calls.at(-1)!.join(" ");
    expect(sql).toContain("IS DISTINCT FROM");
    expect(stats.updated).toBe(0);
  });
});
