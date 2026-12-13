import { expect, it, vi } from "vitest";

const { count, findFirst, findMany } = vi.hoisted(() => ({
  count: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: { affairReply: { count, findMany }, affair: { findFirst } } }));
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));

import {
  countPublishedAffairReplies,
  getPublicAffairForReplies,
  getPublishedAffairReplies,
} from "../affair-replies";

it("only selects signed, published replies to public affairs and keeps receipt data private", async () => {
  findMany.mockResolvedValueOnce([]);

  await getPublishedAffairReplies("affair-1");

  expect(findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        affairId: "affair-1",
        publishedAt: { not: null },
        affair: expect.objectContaining({
          publicationStatus: "PUBLISHED",
          politician: expect.objectContaining({ publicationStatus: "PUBLISHED" }),
        }),
      },
      select: { id: true, author: true, text: true, publishedAt: true },
    })
  );
});

it("provides only a published reply count to the indexable affair page", async () => {
  count.mockResolvedValueOnce(1);

  await expect(countPublishedAffairReplies("affair-1")).resolves.toBe(1);
  expect(count).toHaveBeenCalledWith({
    where: {
      affairId: "affair-1",
      publishedAt: { not: null },
      affair: expect.objectContaining({
        publicationStatus: "PUBLISHED",
        politician: expect.objectContaining({ publicationStatus: "PUBLISHED" }),
      }),
    },
  });
});

it("resolves aliases without bypassing the public affair and politician filters", async () => {
  const affair = { id: "affair-1", slug: "affaire-reelle", title: "Affaire fictive" };
  findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(affair);

  await expect(getPublicAffairForReplies("ancien-slug")).resolves.toEqual(affair);
  const scope = {
    publicationStatus: "PUBLISHED",
    politician: expect.objectContaining({ publicationStatus: "PUBLISHED" }),
  };
  const select = { id: true, slug: true, title: true };
  expect(findFirst).toHaveBeenNthCalledWith(1, {
    where: { slug: "ancien-slug", ...scope },
    select,
  });
  expect(findFirst).toHaveBeenNthCalledWith(2, {
    where: { oldSlugs: { has: "ancien-slug" }, ...scope },
    select,
  });
});
