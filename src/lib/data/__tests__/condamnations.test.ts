import { vi } from "vitest";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    affair: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    $queryRaw: vi.fn(),
  },
}));

import { describe, it, expect, beforeEach } from "vitest";
import {
  getCondamnations,
  getCondamnationsStatsByParty,
  getConvictionTotals,
} from "../condamnations";
import { db } from "@/lib/db";
import type { Mock } from "vitest";
import { PUBLIC_PARTY_WHERE } from "@/lib/api/public-contract";

const mockFindMany = db.affair.findMany as Mock;
const mockCount = db.affair.count as Mock;
const mockQueryRaw = db.$queryRaw as Mock;

describe("getCondamnations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindMany.mockResolvedValue([]);
    mockCount.mockResolvedValue(0);
  });

  it("returns a paginated list with default filters (no mandat, certainty=tous)", async () => {
    const result = await getCondamnations({});
    expect(result).toHaveProperty("affairs");
    expect(result).toHaveProperty("total");
    expect(result).toHaveProperty("totalPages");
    expect(result).toHaveProperty("page");
    expect(Array.isArray(result.affairs)).toBe(true);
    expect(result.affairs.length).toBeLessThanOrEqual(30);
    expect(result.page).toBe(1);
  });

  it("conserve la condamnation mais masque intégralement son parti historique non public", async () => {
    mockFindMany.mockResolvedValue([
      {
        id: "affair-public",
        title: "Condamnation publique",
        fineAmount: null,
        partyAtTime: {
          id: "party-draft",
          publicId: "PT000999",
          slug: "parti-draft",
          shortName: "PD",
          name: "Parti DRAFT",
          logoUrl: "https://example.test/draft.svg",
          color: "#123456",
          _count: { politicians: 0 },
        },
      },
      {
        id: "affair-public-party",
        title: "Condamnation avec parti public",
        fineAmount: null,
        partyAtTime: {
          id: "party-public",
          publicId: "PT000001",
          slug: "parti-public",
          shortName: "PP",
          name: "Parti public",
          logoUrl: null,
          color: "#654321",
          _count: { politicians: 1 },
        },
      },
    ]);
    mockCount.mockResolvedValue(2);

    const result = await getCondamnations({});

    expect(result.affairs).toHaveLength(2);
    expect(result.affairs[0]).toMatchObject({ id: "affair-public", partyAtTime: null });
    expect(result.affairs[1]).toMatchObject({
      id: "affair-public-party",
      partyAtTime: {
        id: "party-public",
        publicId: "PT000001",
        slug: "parti-public",
        name: "Parti public",
      },
    });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("party-draft");
    expect(serialized).not.toContain("PT000999");
    expect(serialized).not.toContain("draft.svg");
    expect(serialized).not.toContain("#123456");
  });

  it("passes mandat=depute as mandates.some.type filter", async () => {
    await getCondamnations({ mandat: "depute" });
    expect(mockFindMany).toHaveBeenCalledOnce();
    const args = mockFindMany.mock.calls[0]![0];
    expect(args.where.politician.mandates.some.type.in).toEqual(["DEPUTE", "DEPUTE_EUROPEEN"]);
  });

  it("passes certainty=etabli as status filter (single status)", async () => {
    await getCondamnations({ certainty: "etabli" });
    const args = mockFindMany.mock.calls[0]![0];
    expect(args.where.status.in).toEqual(["CONDAMNATION_DEFINITIVE"]);
  });

  it("passes certainty=prononcee as status filter (non-final convictions)", async () => {
    await getCondamnations({ certainty: "prononcee" });
    const args = mockFindMany.mock.calls[0]![0];
    expect(args.where.status.in).toEqual([
      "CONDAMNATION_PREMIERE_INSTANCE",
      "APPEL_EN_COURS",
      "CONDAMNATION_EN_APPEL",
      "POURVOI_EN_CASSATION",
    ]);
  });

  it("omits status filter when certainty=tous (default)", async () => {
    await getCondamnations({});
    const args = mockFindMany.mock.calls[0]![0];
    expect(args.where.status).toBeUndefined();
  });

  it("compte à part les condamnations rattachées à un autre parti au moment des faits", async () => {
    mockCount.mockResolvedValueOnce(7).mockResolvedValueOnce(1);

    const result = await getCondamnations({ partiSlug: "rn" });

    expect(result.total).toBe(7);
    expect(result.otherPartyAtTimeTotal).toBe(1);
    expect(mockCount).toHaveBeenCalledTimes(2);
    const listWhere = mockCount.mock.calls[0]![0].where;
    const shareWhere = mockCount.mock.calls[1]![0].where;
    // Same population as the list, narrowed to a public party at the time that is not the filter.
    expect(shareWhere.AND[0]).toEqual(listWhere);
    expect(shareWhere.AND[1]).toEqual({
      partyAtTime: { slug: { not: "rn" }, ...PUBLIC_PARTY_WHERE },
    });
  });

  it("ne lance pas ce second comptage sans filtre de parti", async () => {
    const result = await getCondamnations({});
    expect(mockCount).toHaveBeenCalledOnce();
    expect(result.otherPartyAtTimeTotal).toBe(0);
  });

  it("applies partiSlug behind the public Party boundary", async () => {
    await getCondamnations({ partiSlug: "rn" });
    const args = mockFindMany.mock.calls[0]![0];
    expect(args.where.OR).toEqual([
      {
        partyAtTime: {
          slug: "rn",
          ...PUBLIC_PARTY_WHERE,
        },
      },
      {
        politician: {
          currentParty: {
            slug: "rn",
            ...PUBLIC_PARTY_WHERE,
          },
        },
      },
    ]);
  });

  it("retourne zéro condamnation pour un parti caché et conserve un parti public", async () => {
    mockFindMany.mockImplementation(async (args: { where?: unknown }) => {
      const where = JSON.stringify(args.where);
      if (!where.includes('"slug":"parti-public"')) return [];
      return [
        {
          id: "condamnation-publique",
          title: "Condamnation publique",
          fineAmount: null,
          partyAtTime: {
            id: "party-public",
            publicId: "PT000001",
            slug: "parti-public",
            shortName: "PP",
            name: "Parti public",
            foundedDate: null,
            _count: { politicians: 1 },
          },
        },
      ];
    });
    mockCount.mockImplementation(async (args: { where?: unknown }) =>
      JSON.stringify(args.where).includes('"slug":"parti-public"') ? 1 : 0
    );

    const hidden = await getCondamnations({ partiSlug: "parti-interne" });
    const visible = await getCondamnations({ partiSlug: "parti-public" });

    expect(hidden).toMatchObject({ affairs: [], total: 0 });
    expect(visible).toMatchObject({
      total: 1,
      affairs: [expect.objectContaining({ id: "condamnation-publique" })],
    });
  });

  it("applies pagination correctly (page 2 skips 30)", async () => {
    await getCondamnations({ page: 2 });
    const args = mockFindMany.mock.calls[0]![0];
    expect(args.skip).toBe(30);
    expect(args.take).toBe(30);
  });

  it("le tri par date place les décisions non datées à la fin, sans date technique", async () => {
    await getCondamnations({});
    const args = mockFindMany.mock.calls[0]![0];
    expect(args.orderBy).toEqual([{ verdictDate: { sort: "desc", nulls: "last" } }, { id: "asc" }]);
  });

  it("classe les identifiants en base avant de charger une seule page de cartes", async () => {
    mockQueryRaw.mockResolvedValue([{ id: "grave" }, { id: "recent" }]);
    mockFindMany.mockResolvedValue([
      { id: "recent", fineAmount: null, partyAtTime: null },
      { id: "grave", fineAmount: null, partyAtTime: null },
    ]);
    mockCount.mockResolvedValue(62);
    const result = await getCondamnations({
      sort: "recent",
      certainty: "etabli",
      page: 2,
      mandat: "depute",
      partiSlug: "parti-public",
    });
    expect(result.affairs.map((a) => a.id)).toEqual(["grave", "recent"]);
    expect(result).toMatchObject({ total: 62, totalPages: 3, page: 2 });
    const sql = mockQueryRaw.mock.calls[0]![0];
    expect(sql.sql).toContain('EXTRACT(YEAR FROM a."verdictDate") DESC NULLS LAST');
    expect(sql.sql).toContain('a.severity ASC, a."verdictDate" DESC NULLS LAST, a.id ASC');
    expect(sql.values.slice(-2)).toEqual([30, 30]);
    expect(sql.values).toContain("PUBLISHED");
    expect(sql.values).toContain("DIRECT");
    expect(sql.values).toContain("PENAL");
    expect(sql.values).toContainEqual(["CONDAMNATION_DEFINITIVE"]);
    expect(sql.values).toContainEqual(["DEPUTE", "DEPUTE_EUROPEEN"]);
    expect(sql.values).toContain("parti-public");
    expect(sql.sql).toContain('FROM "Candidacy" public_party_candidacy');
    expect(sql.sql).not.toMatch(/createdAt|updatedAt/);
    expect(mockFindMany.mock.calls[0]![0]).toMatchObject({
      where: {
        id: { in: ["grave", "recent"] },
        status: { in: ["CONDAMNATION_DEFINITIVE"] },
        jurisdictionOrder: "PENAL",
        politician: { publicationStatus: "PUBLISHED" },
      },
      skip: 0,
      take: 30,
    });
  });

  it("ne charge aucune autre affaire quand la page triée est vide", async () => {
    mockQueryRaw.mockResolvedValue([]);
    await getCondamnations({ sort: "recent" });
    expect(mockFindMany.mock.calls[0]![0].where.id).toEqual({ in: [] });
  });

  it("sort=nom uses politician lastName asc", async () => {
    await getCondamnations({ sort: "nom" });
    const args = mockFindMany.mock.calls[0]![0];
    expect(args.orderBy[0]).toEqual({ politician: { lastName: "asc" } });
  });
});

describe("getConvictionTotals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindMany.mockResolvedValue([]);
    mockCount.mockResolvedValue(0);
  });

  // The meta description once announced 66 convictions above a list of 80: its counters had
  // their own filter. Both now count with the filter of the list, and this fails if they part.
  it.each([{}, { mandat: "depute" as const }, { mandat: "locaux" as const }])(
    "compte avec le filtre exact de la liste pour %j",
    async (filters) => {
      await getCondamnations({ ...filters, certainty: "etabli" });
      await getCondamnations({ ...filters, certainty: "prononcee" });
      const listWheres = mockCount.mock.calls.map((call) => call[0].where);
      mockCount.mockClear();

      await getConvictionTotals(filters);
      const totalWheres = mockCount.mock.calls.map((call) => call[0].where);

      expect(listWheres).toHaveLength(2);
      expect(totalWheres).toEqual(listWheres);
    }
  );

  it("rend le total de chaque groupe de la liste", async () => {
    mockCount.mockImplementation(async ({ where }) =>
      where.status.in.includes("CONDAMNATION_DEFINITIVE") ? 41 : 80
    );

    const list = await getCondamnations({ certainty: "prononcee" });
    const totals = await getConvictionTotals();

    expect(totals).toEqual({ totalDef: 41, totalPro: 80 });
    expect(totals.totalPro).toBe(list.total);
  });
});

describe("getCondamnationsStatsByParty", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns stats with calculated tauxDefinitif from DB counts", async () => {
    mockQueryRaw.mockResolvedValue([
      {
        partyId: "p1",
        partySlug: "rn",
        partyShortName: "RN",
        partyName: "Rassemblement National",
        nSuivis: BigInt(100),
        nCondamnesDefinitifs: BigInt(10),
        nCondamnesPrononces: BigInt(3),
      },
      {
        partyId: "p2",
        partySlug: "lr",
        partyShortName: "LR",
        partyName: "Les Républicains",
        nSuivis: BigInt(50),
        nCondamnesDefinitifs: BigInt(0),
        nCondamnesPrononces: BigInt(1),
      },
    ]);
    const rows = await getCondamnationsStatsByParty();
    expect(rows).toHaveLength(2);
    expect(rows[0]!).toMatchObject({
      partyId: "p1",
      partySlug: "rn",
      partyShortName: "RN",
      nSuivis: 100,
      nCondamnesDefinitifs: 10,
      nCondamnesPrononces: 3,
      tauxDefinitif: 0.1,
    });
    expect(rows[1]!.tauxDefinitif).toBe(0);
  });

  it("handles empty result", async () => {
    mockQueryRaw.mockResolvedValue([]);
    const rows = await getCondamnationsStatsByParty();
    expect(rows).toEqual([]);
  });

  it("converts bigint DB counts to number safely", async () => {
    mockQueryRaw.mockResolvedValue([
      {
        partyId: "p1",
        partySlug: "x",
        partyShortName: "X",
        partyName: "X Party",
        nSuivis: BigInt(0),
        nCondamnesDefinitifs: BigInt(0),
        nCondamnesPrononces: BigInt(0),
      },
    ]);
    const rows = await getCondamnationsStatsByParty();
    expect(rows[0]!.nSuivis).toBe(0);
    expect(rows[0]!.nCondamnesDefinitifs).toBe(0);
    expect(rows[0]!.tauxDefinitif).toBe(0); // division by zero guard
  });
});
