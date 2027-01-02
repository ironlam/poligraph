import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  affairFindMany: vi.fn(),
  markReviewedNoChange: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: { affair: { findMany: h.affairFindMany } } }));
vi.mock("../actions", () => ({ markReviewedNoChange: h.markReviewedNoChange }));

import { markReviewedNoChangeBatch } from "../batch";

const meta = { ip: "203.0.113.1", userAgent: "test" };

describe("markReviewedNoChangeBatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.affairFindMany.mockResolvedValue([
      { id: "b", title: "Affaire B" },
      { id: "c", title: "Affaire C" },
    ]);
  });

  it("runs each review with the batch guard and sorts what it skipped", async () => {
    h.markReviewedNoChange
      .mockResolvedValueOnce({ ok: true, deduped: false })
      .mockResolvedValueOnce({ ok: false, reason: "not_batchable" })
      .mockResolvedValueOnce({ ok: false, reason: "no_monitoring" });

    const result = await markReviewedNoChangeBatch(["a", "b", "c"], "admin", meta);

    expect(result).toEqual({ done: 1, changed: ["Affaire B"], failed: ["Affaire C"] });
    for (const call of h.markReviewedNoChange.mock.calls) {
      expect(call[0]).toMatchObject({ batch: true, actorId: "admin", audit: meta });
    }
    // A fresh key per affair: two affairs never share a check key.
    const keys = h.markReviewedNoChange.mock.calls.map((call) => call[0].requestKey);
    expect(new Set(keys).size).toBe(3);
  });

  it("keeps going after an error and keeps the reviews already recorded", async () => {
    h.markReviewedNoChange
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce({ ok: true, deduped: false });

    const result = await markReviewedNoChangeBatch(["b", "a"], "admin", meta);

    expect(result).toEqual({ done: 1, changed: [], failed: ["Affaire B"] });
  });

  it("reads no title when nothing was skipped", async () => {
    h.markReviewedNoChange.mockResolvedValue({ ok: true, deduped: false });
    await markReviewedNoChangeBatch(["a"], "admin", meta);
    expect(h.affairFindMany).not.toHaveBeenCalled();
  });

  it("falls back to the ids when the title lookup fails", async () => {
    h.markReviewedNoChange.mockResolvedValue({ ok: false, reason: "not_batchable" });
    h.affairFindMany.mockRejectedValue(new Error("pool"));
    const result = await markReviewedNoChangeBatch(["a"], "admin", meta);
    expect(result).toEqual({ done: 0, changed: ["a"], failed: [] });
  });
});
