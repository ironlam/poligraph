import { describe, expect, it, vi } from "vitest";

const { queryRaw, findMany } = vi.hoisted(() => ({ queryRaw: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $queryRaw: queryRaw, candidacy: { findMany } } }));
vi.mock("@/lib/elections/election-id", () => ({
  getElectionIdBySlug: vi.fn(async () => "election-2027"),
}));

import { resolveSearchShortcuts } from "../shortcuts";

describe("resolveSearchShortcuts", () => {
  it("ne lit rien en base pour une recherche ordinaire", async () => {
    queryRaw.mockReset();
    expect(await resolveSearchShortcuts("bardella")).toEqual([]);
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it("renvoie la liste des candidats sans lecture", async () => {
    queryRaw.mockReset();
    expect(await resolveSearchShortcuts("candidats 2027")).toEqual([
      {
        label: "Candidats à la présidentielle 2027",
        href: "/elections/presidentielle-2027/candidats",
      },
    ]);
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it("mène aux condamnations définitives du parti nommé", async () => {
    queryRaw.mockReset().mockResolvedValueOnce([{ id: "party-rn", shortName: "RN" }]);
    expect(await resolveSearchShortcuts("condamnés FN")).toEqual([
      {
        label: "Personnalités RN condamnées définitivement",
        href: "/politiques?party=party-rn&conviction=true&financing=true",
      },
    ]);
    const sql = queryRaw.mock.calls[0]![0] as { values: unknown[] };
    expect(sql.values).toContain("rassemblement-national");
  });

  it("ne propose la fiche programme qu'à une personne candidate", async () => {
    queryRaw.mockReset().mockResolvedValueOnce([{ id: "p1" }]);
    findMany.mockReset().mockResolvedValueOnce([]);
    expect(await resolveSearchShortcuts("programme dupont")).toEqual([]);

    queryRaw.mockReset().mockResolvedValueOnce([{ id: "p2" }]);
    findMany
      .mockReset()
      .mockResolvedValueOnce([
        { politician: { id: "p2", slug: "jordan-bardella", fullName: "Jordan Bardella" } },
      ]);
    expect(await resolveSearchShortcuts("programme bardella")).toEqual([
      {
        label: "Programme de Jordan Bardella (présidentielle 2027)",
        href: "/elections/presidentielle-2027/candidats/jordan-bardella",
      },
    ]);
  });
});
