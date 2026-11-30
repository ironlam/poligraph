import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma";
import type { RSSItem } from "@/lib/api/rss";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  create: vi.fn(),
  fetchAllFeeds: vi.fn(),
  findMentions: vi.fn(),
  findPartyMentions: vi.fn(),
  verifyMentions: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    mandate: { findMany: vi.fn(async () => []) },
    pressArticle: { findUnique: mocks.findUnique, create: mocks.create },
  },
}));
vi.mock("@/lib/api", () => ({
  RSSClient: class {
    fetchAllFeeds = mocks.fetchAllFeeds;
  },
}));
vi.mock("@/lib/name-matching", () => ({
  buildPartyIndex: vi.fn(async () => []),
  buildPoliticianIndex: vi.fn(async () => []),
  findMentions: mocks.findMentions,
  findPartyMentions: mocks.findPartyMentions,
}));
vi.mock("@/lib/identity/mention-blocklist", () => ({
  loadMentionBlocklist: vi.fn(async () => ({ isBlocked: () => false })),
}));
vi.mock("@/services/sync/press-mention-verify", () => ({ verifyMentions: mocks.verifyMentions }));

import { syncPress } from "../press";

const item: RSSItem = {
  guid: "guid-1",
  title: "Article témoin",
  link: "https://www.lemonde.fr/article-temoin",
  description: "Description témoin",
  pubDate: new Date("2026-11-30T08:00:00Z"),
};

function feed(items: RSSItem[], source = "lemonde") {
  return [source, { source, title: source, items }] as const;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findUnique.mockResolvedValue(null);
  mocks.create.mockResolvedValue({ id: "article-1" });
  mocks.fetchAllFeeds.mockResolvedValue(new Map([feed([item])]));
  mocks.findMentions.mockReturnValue([]);
  mocks.findPartyMentions.mockReturnValue([]);
});

describe("syncPress : unicité des articles", () => {
  it.each([false, true])(
    "ignore une URL déjà présente avec un autre GUID avant la vérification IA, dryRun=%s",
    async (dryRun) => {
      mocks.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "existant" });
      const stats = await syncPress({ dryRun });
      expect(stats).toMatchObject({ articlesNew: 0, articlesSkipped: 1, errors: [] });
      expect(mocks.findUnique).toHaveBeenCalledWith({
        where: { url: item.link },
        select: { id: true },
      });
      expect(mocks.findMentions).not.toHaveBeenCalled();
      expect(mocks.verifyMentions).not.toHaveBeenCalled();
      expect(mocks.create).not.toHaveBeenCalled();
    }
  );

  it("ignore un GUID déjà importé même si son URL change", async () => {
    mocks.findUnique.mockResolvedValueOnce({ id: "existant" });
    const stats = await syncPress();
    expect(stats).toMatchObject({ articlesNew: 0, articlesSkipped: 1, errors: [] });
    expect(mocks.findUnique).toHaveBeenCalledTimes(1);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("déduplique deux flux partageant une URL et des GUID différents", async () => {
    mocks.fetchAllFeeds.mockResolvedValue(
      new Map([feed([item]), feed([{ ...item, guid: "autre-guid" }], "autre-flux")])
    );
    mocks.findUnique.mockImplementation(async ({ where }) =>
      where.url === item.link && mocks.create.mock.calls.length > 0 ? { id: "article-1" } : null
    );
    const stats = await syncPress();
    expect(stats).toMatchObject({
      articlesTotal: 2,
      articlesNew: 1,
      articlesSkipped: 1,
      errors: [],
    });
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])(
    "préserve les nouveaux articles et leurs mentions, dryRun=%s",
    async (dryRun) => {
      mocks.findMentions.mockReturnValue([
        { politicianId: "personne-1", matchedName: "Nom témoin" },
      ]);
      mocks.findPartyMentions.mockReturnValue([
        { partyId: "parti-1", matchedName: "Parti témoin" },
      ]);
      mocks.verifyMentions.mockResolvedValue([{ politicianId: "personne-1", confirmed: true }]);
      const stats = await syncPress({ dryRun });
      expect(stats).toMatchObject({
        articlesNew: 1,
        articlesSkipped: 0,
        mentionsCreated: 1,
        partyMentionsCreated: 1,
        errors: [],
      });
      expect(mocks.create).toHaveBeenCalledTimes(dryRun ? 0 : 1);
      if (!dryRun)
        expect(mocks.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            url: item.link,
            externalId: item.guid,
            mentions: { create: [{ politicianId: "personne-1", matchedName: "Nom témoin" }] },
            partyMentions: { create: [{ partyId: "parti-1", matchedName: "Parti témoin" }] },
          }),
        });
    }
  );

  it.each(["url", "guid"])("absorbe la course entre deux imports sur %s", async (key) => {
    mocks.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Conflit", { code: "P2002", clientVersion: "7" })
    );
    mocks.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    if (key === "guid") mocks.findUnique.mockResolvedValueOnce(null);
    mocks.findUnique.mockResolvedValueOnce({ id: "import-concurrent" });
    const stats = await syncPress();
    expect(stats).toMatchObject({
      articlesNew: 0,
      articlesSkipped: 1,
      mentionsCreated: 0,
      partyMentionsCreated: 0,
      errors: [],
    });
  });

  it.each(["P2002", "P2003"])("conserve une erreur %s sans article concurrent", async (code) => {
    mocks.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Échec de création", { code, clientVersion: "7" })
    );
    const stats = await syncPress();
    expect(stats.articlesSkipped).toBe(0);
    expect(stats.articlesNew).toBe(0);
    expect(stats.errors).toHaveLength(1);
  });
});
