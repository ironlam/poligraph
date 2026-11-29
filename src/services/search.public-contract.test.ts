import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  db: {
    $queryRaw: vi.fn(),
    politician: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

import { Prisma, MandateType } from "@/generated/prisma";
import { db } from "@/lib/db";
import { searchPoliticians } from "./search";

const HYDRATED_ROW = {
  id: "published-1",
  slug: "published-person",
  fullName: "Personne Publiée",
  firstName: "Personne",
  lastName: "Publiée",
  photoUrl: null,
  currentParty: null,
  mandates: [],
  _count: { affairs: 0 },
};

describe("public search publication contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("locks the name SQL and hydration to PUBLISHED politicians and affairs", async () => {
    vi.mocked(db.$queryRaw).mockResolvedValue([{ id: "published-1" }] as never);
    vi.mocked(db.politician.findMany)
      .mockResolvedValueOnce([{ id: "published-1" }] as never)
      .mockResolvedValueOnce([HYDRATED_ROW] as never);

    const result = await searchPoliticians({ query: "publiée" });

    expect(result.total).toBe(1);
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);

    const sql = (vi.mocked(db.$queryRaw).mock.calls[0]?.[0] as unknown as Prisma.Sql).sql;
    expect(sql).toContain(`p."publicationStatus" = 'PUBLISHED'`);

    expect(db.politician.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          id: { in: ["published-1"] },
          publicationStatus: "PUBLISHED",
        },
        select: expect.objectContaining({
          _count: {
            select: {
              affairs: { where: { publicationStatus: "PUBLISHED" } },
            },
          },
        }),
      })
    );
  });

  it("locks the non-FTS public search and affair count to PUBLISHED", async () => {
    vi.mocked(db.politician.findMany).mockResolvedValue([] as never);
    vi.mocked(db.politician.count).mockResolvedValue(0);

    await searchPoliticians({ query: "" });

    expect(db.politician.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [{ publicationStatus: "PUBLISHED" }],
        },
        select: expect.objectContaining({
          _count: {
            select: {
              affairs: { where: { publicationStatus: "PUBLISHED" } },
            },
          },
        }),
      })
    );
    expect(db.politician.count).toHaveBeenCalledWith({
      where: { AND: [{ publicationStatus: "PUBLISHED" }] },
    });
  });
  it("applies public filters to the ranked name matches and pages them in rank order", async () => {
    vi.mocked(db.$queryRaw).mockResolvedValue([
      { id: "first" },
      { id: "filtered-out" },
      { id: "second" },
      { id: "third" },
    ] as never);
    vi.mocked(db.politician.findMany)
      .mockResolvedValueOnce([{ id: "third" }, { id: "second" }, { id: "first" }] as never)
      .mockResolvedValueOnce([{ ...HYDRATED_ROW, id: "second", slug: "second" }] as never);

    const result = await searchPoliticians(
      { query: "publiée", mandateType: MandateType.DEPUTE, hasAffairs: false },
      2,
      1
    );

    expect(db.politician.findMany).toHaveBeenNthCalledWith(1, {
      where: {
        AND: [
          { publicationStatus: "PUBLISHED" },
          { mandates: { some: { type: MandateType.DEPUTE, isCurrent: true } } },
          { affairs: { none: { publicationStatus: "PUBLISHED" } } },
          { id: { in: ["first", "filtered-out", "second", "third"] } },
        ],
      },
      select: { id: true },
    });
    expect(db.politician.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { id: { in: ["second"] }, publicationStatus: "PUBLISHED" } })
    );
    expect(result).toMatchObject({ total: 3, page: 2, totalPages: 3 });
    expect(result.results).toMatchObject([{ slug: "second" }]);
  });

  it("propagates database errors", async () => {
    const error = new Error("Failed database connection");
    vi.mocked(db.$queryRaw).mockRejectedValue(error);
    await expect(searchPoliticians({ query: "publiée" })).rejects.toBe(error);
    expect(db.politician.findMany).not.toHaveBeenCalled();
  });
});
