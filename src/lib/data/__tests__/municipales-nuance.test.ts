import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  communeFindUnique: vi.fn(),
  electionFindUnique: vi.fn(),
  candidacyFindMany: vi.fn(),
  candidacyFindFirst: vi.fn(),
  affairGroupBy: vi.fn(),
  mandateFindFirst: vi.fn(),
  communeElectionRoundFindMany: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    commune: { findUnique: mocks.communeFindUnique },
    election: { findUnique: mocks.electionFindUnique },
    candidacy: { findMany: mocks.candidacyFindMany, findFirst: mocks.candidacyFindFirst },
    affair: { groupBy: mocks.affairGroupBy },
    mandate: { findFirst: mocks.mandateFindFirst },
    communeElectionRound: { findMany: mocks.communeElectionRoundFindMany },
    $queryRaw: mocks.queryRaw,
  },
}));

import { getCommune } from "@/lib/data/municipales";
import { computeDepartmentPartyDataLive } from "@/services/sync/compute-municipales-snapshots";

const candidat = (
  listName: string,
  listPosition: number,
  partyLabel: string | null,
  nuanceCode: string | null
) => ({
  id: `${listName}-${listPosition}`,
  politicianId: null,
  listName,
  listPosition,
  partyLabel,
  nuanceCode,
  round1Votes: null,
  round1Pct: null,
  round2Votes: null,
  round2Pct: null,
  candidate: { gender: "F" },
  politician: null,
});

describe("municipales 2026 : nuance officielle des listes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.communeFindUnique.mockResolvedValue({ id: "35238", name: "Rennes" });
    mocks.electionFindUnique.mockResolvedValue({
      id: "election-1",
      round1Date: new Date("2026-03-15"),
      round2Date: null,
    });
    mocks.affairGroupBy.mockResolvedValue([]);
    mocks.mandateFindFirst.mockResolvedValue(null);
    mocks.communeElectionRoundFindMany.mockResolvedValue([]);
  });

  it("affiche le libellé de la grille porté par la tête de liste, jamais le sigle de parti dérivé", async () => {
    mocks.candidacyFindMany.mockResolvedValue([
      candidat("Rennes en commun", 1, "NFP", "LUG"),
      candidat("Rennes en commun", 2, "NFP", null),
      candidat("Rennes fière", 1, "RN", "LEXD"),
    ]);

    const commune = await getCommune("35238");
    const nuances = Object.fromEntries(commune!.lists.map((l) => [l.name, l.nuance]));

    expect(nuances).toEqual({
      "Rennes en commun": { code: "LUG", libelle: "Union de la gauche" },
      "Rennes fière": { code: "LEXD", libelle: "Extrême droite" },
    });
  });

  it("n'affiche aucune nuance tant que la tête de liste n'en porte pas, même avec un sigle importé", async () => {
    mocks.candidacyFindMany.mockResolvedValue([candidat("Liste A", 1, "NFP", null)]);

    const commune = await getCommune("35238");

    expect(commune!.lists[0]!.nuance).toBeNull();
  });
});

describe("carte des municipales 2026 : listes par nuance", () => {
  it("compte une liste par tête de liste nuancée, sans lire le sigle de parti dérivé", async () => {
    mocks.queryRaw.mockResolvedValue([
      { departmentCode: "35", partyLabel: "LUG", listCount: 12 },
      { departmentCode: "35", partyLabel: "LDVD", listCount: 9 },
    ]);

    const data = await computeDepartmentPartyDataLive("election-1");
    const sql = (mocks.queryRaw.mock.calls[0]![0] as { sql: string }).sql;

    expect(sql).toContain('"nuanceCode"');
    expect(sql).toContain('"listPosition" = 1');
    expect(sql).not.toContain('c."partyLabel"');
    expect(data[0]).toMatchObject({ code: "35", dominantParty: "LUG", totalLists: 21 });
  });
});
