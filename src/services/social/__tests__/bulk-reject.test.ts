import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
  auditCreateMany: vi.fn(),
}));

vi.mock("@/lib/db", () => {
  const tx = {
    socialPost: { findMany: h.findMany, updateMany: h.updateMany },
    auditLog: { createMany: h.auditCreateMany },
  };
  return { db: { $transaction: (fn: (t: unknown) => unknown) => fn(tx) } };
});

import {
  STALE_SOCIAL_POST_CAP,
  STALE_SOCIAL_POST_DAYS,
  rejectSocialPostsBulk,
  rejectStaleSocialPosts,
  staleSocialPostCutoff,
} from "../bulk-reject";

const meta = { ip: "203.0.113.1", userAgent: "test" };
const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}` }));

describe("rejectSocialPostsBulk", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects only the posts still waiting, and counts the others as skipped", async () => {
    h.findMany.mockResolvedValue(ids(2));
    h.updateMany.mockResolvedValue({ count: 2 });
    const result = await rejectSocialPostsBulk(["p0", "p1", "p9"], meta);

    expect(result).toEqual({ ok: true, rejected: 2, skipped: 1 });
    expect(h.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["p0", "p1"] }, status: "PENDING_REVIEW" },
      data: { status: "REJECTED" },
    });
    expect(h.auditCreateMany.mock.calls[0]![0].data).toHaveLength(2);
  });

  it("rolls back and says so when a post left review between the read and the write", async () => {
    h.findMany.mockResolvedValue(ids(2));
    h.updateMany.mockResolvedValue({ count: 1 });
    expect(await rejectSocialPostsBulk(["p0", "p1"], meta)).toEqual({
      ok: false,
      reason: "CHANGED",
    });
    expect(h.auditCreateMany).not.toHaveBeenCalled();
  });
});

describe("rejectStaleSocialPosts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("targets the posts created before the cutoff", async () => {
    const now = new Date("2027-01-02T12:00:00Z");
    h.findMany.mockResolvedValue(ids(3));
    h.updateMany.mockResolvedValue({ count: 3 });
    const cutoff = staleSocialPostCutoff(now);
    const result = await rejectStaleSocialPosts(cutoff, meta, now);

    expect(result).toEqual({ ok: true, rejected: 3, skipped: 0 });
    expect(h.findMany.mock.calls[0]![0].where).toEqual({
      createdAt: { lt: cutoff },
      status: "PENDING_REVIEW",
    });
    expect(staleSocialPostCutoff(now).toISOString()).toBe(
      new Date(now.getTime() - STALE_SOCIAL_POST_DAYS * 86_400_000).toISOString()
    );
  });

  it("accepts exactly the cap and refuses one past it, whole", async () => {
    h.findMany.mockResolvedValueOnce(ids(STALE_SOCIAL_POST_CAP));
    h.updateMany.mockResolvedValueOnce({ count: STALE_SOCIAL_POST_CAP });
    const cutoff = staleSocialPostCutoff();
    expect(await rejectStaleSocialPosts(cutoff, meta)).toMatchObject({ ok: true });

    h.findMany.mockResolvedValueOnce(ids(STALE_SOCIAL_POST_CAP + 1));
    expect(await rejectStaleSocialPosts(cutoff, meta)).toEqual({
      ok: false,
      reason: "TOO_MANY",
      count: STALE_SOCIAL_POST_CAP + 1,
    });
    expect(h.updateMany).toHaveBeenCalledTimes(1);
  });
});

describe("rejectStaleSocialPosts cutoff", () => {
  it("refuses a cutoff more recent than the rule allows", async () => {
    const now = new Date("2027-01-02T12:00:00Z");
    const tooRecent = new Date(staleSocialPostCutoff(now).getTime() + 1);
    expect(await rejectStaleSocialPosts(tooRecent, meta, now)).toEqual({
      ok: false,
      reason: "CUTOFF_TOO_RECENT",
    });
  });
});
