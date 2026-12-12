import { expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ db: { affairReply: { findMany } } }));
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { getPublishedAffairReplies } from "../affair-replies";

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
