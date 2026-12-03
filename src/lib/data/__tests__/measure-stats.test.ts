import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ groupBy: vi.fn(), count: vi.fn(), findFirst: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { measure: mocks } }));
import { getPublicMeasureStatsByCandidacy } from "../measures";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.count.mockResolvedValue(0);
  mocks.findFirst.mockResolvedValue(null);
});

describe("measure statistics and metadata themes", () => {
  it("selects the top three public presidential themes with deterministic ties, without extra SQL", async () => {
    mocks.groupBy.mockResolvedValue([
      { theme: "SANTE", _count: { _all: 10 } },
      { theme: "SOCIAL_TRAVAIL", _count: { _all: 100 } },
      { theme: "RETRAITES", _count: { _all: 10 } },
      { theme: "INSTITUTIONS", _count: { _all: 3 } },
      { theme: "IMMIGRATION", _count: { _all: 20 } },
    ]);
    const stats = await getPublicMeasureStatsByCandidacy("candidacy-test");
    expect(stats.topThemes).toEqual(["IMMIGRATION", "RETRAITES", "SANTE"]);
    expect(stats.themesCoveredCount).toBe(4);
    expect(mocks.groupBy).toHaveBeenCalledTimes(1);
    expect(mocks.count).toHaveBeenCalledTimes(1);
    expect(mocks.findFirst).toHaveBeenCalledTimes(2);
    expect(mocks.groupBy.mock.calls[0]![0].where).toMatchObject({
      candidacyId: "candidacy-test",
      withdrawnAt: null,
      publicationStatus: "PUBLISHED",
    });
  });
  it("returns no themes for an empty public corpus", async () => {
    mocks.groupBy.mockResolvedValue([]);
    expect(await getPublicMeasureStatsByCandidacy("empty")).toMatchObject({
      measureCount: 0,
      themesCoveredCount: 0,
      topThemes: [],
    });
  });
});
