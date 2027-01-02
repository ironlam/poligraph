import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  affairFindMany: vi.fn(),
  proposalFindMany: vi.fn(),
  markReviewedNoChange: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    affair: { findMany: h.affairFindMany },
    affairUpdateProposal: { findMany: h.proposalFindMany },
  },
}));
vi.mock("../actions", () => ({ markReviewedNoChange: h.markReviewedNoChange }));

import { markReviewedNoChangeBatch } from "../batch";

describe("markReviewedNoChangeBatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.affairFindMany.mockResolvedValue([
      { id: "a", title: "Affaire A" },
      { id: "b", title: "Affaire B" },
    ]);
    h.proposalFindMany.mockResolvedValue([{ affairId: "b" }]);
  });

  it("runs each review with the batch guard and names the ones skipped", async () => {
    h.markReviewedNoChange
      .mockResolvedValueOnce({ ok: true, deduped: false })
      .mockResolvedValueOnce({ ok: false, reason: "not_batchable" });

    const result = await markReviewedNoChangeBatch(["a", "b"], "admin");

    expect(result).toEqual({
      done: 1,
      skipped: [{ affairId: "b", title: "Affaire B", reason: "not_batchable" }],
    });
    expect(h.markReviewedNoChange.mock.calls[0]![0]).toMatchObject({
      affairId: "a",
      batch: { hasPendingProposal: false },
    });
    expect(h.markReviewedNoChange.mock.calls[1]![0]).toMatchObject({
      affairId: "b",
      batch: { hasPendingProposal: true },
    });
    // A fresh key per affair: two affairs never share a check key.
    expect(h.markReviewedNoChange.mock.calls[0]![0].requestKey).not.toBe(
      h.markReviewedNoChange.mock.calls[1]![0].requestKey
    );
  });
});
