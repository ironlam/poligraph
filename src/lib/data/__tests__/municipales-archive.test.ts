import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  communeFindUnique: vi.fn(),
  electionFindUnique: vi.fn(),
  candidacyFindMany: vi.fn(),
  candidacyFindFirst: vi.fn(),
  affairGroupBy: vi.fn(),
  mandateFindMany: vi.fn(),
  communeElectionRoundFindMany: vi.fn(),
}));

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    commune: { findUnique: mocks.communeFindUnique },
    election: { findUnique: mocks.electionFindUnique },
    candidacy: { findMany: mocks.candidacyFindMany, findFirst: mocks.candidacyFindFirst },
    affair: { groupBy: mocks.affairGroupBy },
    mandate: { findMany: mocks.mandateFindMany },
    communeElectionRound: { findMany: mocks.communeElectionRoundFindMany },
  },
}));

import { getCommune } from "@/lib/data/municipales";

const round1Date = new Date("2026-03-15");
const round2Date = new Date("2026-03-22");
const mandate = {
  startDate: new Date("2020-06-28"),
  startDatePrecision: "DAY",
  endDate: new Date("2026-03-28"),
  isCurrent: false,
  politician: {
    fullName: "Maire Historique",
    lastName: "Historique",
    slug: "maire-historique",
    photoUrl: null,
    blobPhotoUrl: null,
    civility: "M.",
    currentParty: null,
  },
  localData: { partyLabel: null },
};

function candidate(
  candidateName: string,
  listPosition: number,
  listName: string | null = "Liste A"
) {
  return {
    id: `c-${listPosition}`,
    listName,
    listPosition,
    candidateName,
    politicianId: null,
    politician: null,
    candidate: { gender: "F" },
    nuanceCode: null,
    round1Votes: 4396,
    round1Pct: 34.52,
    round1Qualified: true,
    round2Votes: 6262,
    round2Pct: 50,
    isElected: true,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.communeFindUnique.mockResolvedValue({ id: "31557", name: "Commune Test" });
  mocks.electionFindUnique.mockResolvedValue({ id: "municipales", round1Date, round2Date });
  mocks.candidacyFindMany.mockResolvedValue([candidate("Tête publique", 1)]);
  mocks.candidacyFindFirst.mockResolvedValue(null);
  mocks.affairGroupBy.mockResolvedValue([]);
  mocks.mandateFindMany.mockResolvedValue([]);
  mocks.communeElectionRoundFindMany.mockResolvedValue([]);
});

describe("archives municipales : maire sortant au premier tour", () => {
  it("ne prend pas le maire actuel élu après le scrutin, même s'il était candidat en mars", async () => {
    const laterMayor = {
      ...mandate,
      startDate: new Date("2026-12-12"),
      endDate: null,
      isCurrent: true,
    };
    mocks.mandateFindMany.mockImplementation(async ({ where }) =>
      [laterMayor].filter((m) => m.startDate < where.startDate.lt)
    );
    mocks.candidacyFindMany.mockResolvedValue([candidate("Maire élu en décembre", 1)]);
    const commune = await getCommune("31557");

    expect(mocks.mandateFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          type: "MAIRE",
          localData: { communeId: "31557" },
          politician: { publicationStatus: "PUBLISHED" },
          startDate: { lt: round1Date },
          OR: [{ endDate: { gte: round1Date } }, { endDate: null, isCurrent: true }],
        },
        take: 2,
      })
    );
    expect(commune?.incumbentMaire).toBeNull();
    expect(mocks.candidacyFindFirst).not.toHaveBeenCalled();
  });

  it("conserve un maire sortant dont le mandat historique couvrait le scrutin", async () => {
    mocks.mandateFindMany.mockResolvedValue([mandate]);
    mocks.candidacyFindFirst.mockResolvedValue({ id: "c1", listName: "Liste A", listPosition: 1 });
    const commune = await getCommune("31557");

    expect(commune?.incumbentMaire).toMatchObject({
      maire: { fullName: "Maire Historique", mandateStart: mandate.startDate },
      isRunningAgain: true,
      candidacy: { id: "c1", listName: "Liste A" },
    });
  });

  it("ne présume pas un début de mandat établi avant mars si seule l'année 2026 est connue", async () => {
    mocks.mandateFindMany.mockResolvedValue([
      { ...mandate, startDate: new Date("2026-01-01"), startDatePrecision: "YEAR" },
    ]);
    const commune = await getCommune("31557");
    expect(commune?.incumbentMaire).toBeNull();
    expect(mocks.candidacyFindFirst).not.toHaveBeenCalled();
  });

  it("laisse le maire sortant non établi si plusieurs mandats se chevauchent", async () => {
    mocks.mandateFindMany.mockResolvedValue([mandate, mandate]);
    expect((await getCommune("31557"))?.incumbentMaire).toBeNull();
  });

  it("n'affiche pas un maire sortant sans date du premier tour", async () => {
    mocks.electionFindUnique.mockResolvedValue({ id: "municipales", round1Date: null, round2Date });
    expect((await getCommune("31557"))?.incumbentMaire).toBeNull();
    expect(mocks.mandateFindMany).not.toHaveBeenCalled();
  });
});

describe("archives municipales : tête de liste officielle", () => {
  it("garde le nom officiel de la tête absente du roster public sans réexposer son profil", async () => {
    mocks.candidacyFindMany
      .mockResolvedValueOnce([candidate("Deuxième candidate", 2)])
      .mockResolvedValueOnce([
        { listName: "Liste A", candidateName: "Tête officielle", nuanceCode: "LDVG" },
      ]);
    const commune = await getCommune("31557");
    const list = commune?.lists[0];

    expect(mocks.candidacyFindMany.mock.calls[0]?.[0]).toMatchObject({
      where: { OR: [{ politicianId: null }, { politician: { publicationStatus: "PUBLISHED" } }] },
    });
    expect(mocks.candidacyFindMany.mock.calls[1]?.[0]).toEqual({
      where: {
        electionId: "municipales",
        communeId: "31557",
        listPosition: 1,
        listName: { in: ["Liste A"] },
        OR: [{ electoralListId: null }, { electoralList: { publicationStatus: "PUBLISHED" } }],
      },
      select: { listName: true, candidateName: true, nuanceCode: true },
      take: 51,
    });
    expect(list?.teteDeListe).toEqual({ candidateName: "Tête officielle", politician: null });
    expect(list?.members.map((m) => m.candidateName)).toEqual(["Deuxième candidate"]);
    expect(list).toMatchObject({
      round1Votes: 4396,
      round2Votes: 6262,
      round2Pct: 50,
      isElected: true,
    });
  });

  it("ne transforme pas le deuxième candidat en tête si aucune ligne officielle n'est trouvée", async () => {
    mocks.candidacyFindMany
      .mockResolvedValueOnce([candidate("Deuxième candidate", 2)])
      .mockResolvedValueOnce([]);
    const list = (await getCommune("31557"))?.lists[0];
    expect(list?.teteDeListe).toEqual({ candidateName: null, politician: null });
    expect(list?.round2Votes).toBe(6262);
  });

  it("ne tranche pas entre deux têtes officielles contradictoires", async () => {
    mocks.candidacyFindMany
      .mockResolvedValueOnce([candidate("Deuxième candidate", 2)])
      .mockResolvedValueOnce([
        { listName: "Liste A", candidateName: "Tête A", nuanceCode: null },
        { listName: "Liste A", candidateName: "Tête B", nuanceCode: null },
      ]);
    expect((await getCommune("31557"))?.lists[0]?.teteDeListe.candidateName).toBeNull();
  });

  it("conserve la tête publique sans lecture supplémentaire", async () => {
    expect((await getCommune("31557"))?.lists[0]?.teteDeListe.candidateName).toBe("Tête publique");
    expect(mocks.candidacyFindMany).toHaveBeenCalledTimes(1);
  });
});
