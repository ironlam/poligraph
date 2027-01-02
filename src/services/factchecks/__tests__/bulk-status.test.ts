import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  updateMany: vi.fn(),
  auditCreateMany: vi.fn(),
  invalidateEntity: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/lib/db", () => {
  const tx = {
    $queryRaw: h.queryRaw,
    factCheck: { updateMany: h.updateMany },
    auditLog: { createMany: h.auditCreateMany },
  };
  return { db: { $transaction: (fn: (t: unknown) => unknown) => fn(tx) } };
});
vi.mock("@/lib/cache", () => ({ invalidateEntity: h.invalidateEntity }));
vi.mock("@/lib/politicians/profile-snapshot/moderation", () => ({
  refreshProfilesForModeration: h.refresh,
}));

import { setFactCheckStatusBulk } from "../bulk-status";

const meta = { ip: "203.0.113.1", userAgent: "test" };
const row = (id: string, publicationStatus = "DRAFT", verdict = "Faux") => ({
  id,
  publicationStatus,
  verdict,
  title: `Fact-check ${id}`,
});

describe("setFactCheckStatusBulk", () => {
  beforeEach(() => vi.clearAllMocks());

  it("publishes the drafts, then purges and refreshes profiles once", async () => {
    h.queryRaw.mockResolvedValue([row("a"), row("b", "PUBLISHED")]);
    const result = await setFactCheckStatusBulk(["a", "b"], "PUBLISHED", meta);

    expect(result).toEqual({ ok: true, changed: 1, unchanged: 1 });
    expect(h.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["a"] } },
      data: { publicationStatus: "PUBLISHED" },
    });
    expect(h.invalidateEntity).toHaveBeenCalledTimes(1);
    expect(h.refresh).toHaveBeenCalledWith({ factCheckIds: ["a"] }, expect.any(String));
  });

  it("refuses to publish a batch holding a row without the newsroom's verdict", async () => {
    h.queryRaw.mockResolvedValue([row("a"), row("b", "DRAFT", "")]);
    const result = await setFactCheckStatusBulk(["a", "b"], "PUBLISHED", meta);

    expect(result).toEqual({ ok: false, reason: "PENDING_VERDICT", titles: ["Fact-check b"] });
    expect(h.updateMany).not.toHaveBeenCalled();
    expect(h.refresh).not.toHaveBeenCalled();
  });

  it("rejects rows without a verdict", async () => {
    h.queryRaw.mockResolvedValue([row("a", "DRAFT", "")]);
    const result = await setFactCheckStatusBulk(["a"], "REJECTED", meta);
    expect(result).toEqual({ ok: true, changed: 1, unchanged: 0 });
  });

  it("triggers nothing downstream when no status moves", async () => {
    h.queryRaw.mockResolvedValue([row("a", "REJECTED")]);
    const result = await setFactCheckStatusBulk(["a"], "REJECTED", meta);

    expect(result).toEqual({ ok: true, changed: 0, unchanged: 1 });
    expect(h.invalidateEntity).not.toHaveBeenCalled();
    expect(h.refresh).not.toHaveBeenCalled();
  });

  it("refuses a batch that would move a non-draft row", async () => {
    h.queryRaw.mockResolvedValue([row("a"), row("b", "EXCLUDED")]);
    const result = await setFactCheckStatusBulk(["a", "b"], "PUBLISHED", meta);
    expect(result).toEqual({ ok: false, reason: "NOT_DRAFT", titles: ["Fact-check b"] });
    expect(h.updateMany).not.toHaveBeenCalled();
  });

  it("does not purge nor recompute when drafts are rejected (never public)", async () => {
    h.queryRaw.mockResolvedValue([row("a")]);
    const result = await setFactCheckStatusBulk(["a"], "REJECTED", meta);
    expect(result).toEqual({ ok: true, changed: 1, unchanged: 0 });
    expect(h.invalidateEntity).not.toHaveBeenCalled();
    expect(h.refresh).not.toHaveBeenCalled();
  });
});
