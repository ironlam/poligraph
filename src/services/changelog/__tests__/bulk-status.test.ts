import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  updateMany: vi.fn(),
  auditCreateMany: vi.fn(),
  revalidateTags: vi.fn(),
}));

vi.mock("@/lib/db", () => {
  const tx = {
    $queryRaw: h.queryRaw,
    changelogEntry: { updateMany: h.updateMany },
    auditLog: { createMany: h.auditCreateMany },
  };
  return { db: { $transaction: (fn: (t: unknown) => unknown) => fn(tx) } };
});
vi.mock("@/lib/cache", () => ({ revalidateTags: h.revalidateTags }));

import { setChangelogStatusBulk } from "../bulk-status";

const meta = { ip: "203.0.113.1", userAgent: "test" };
const draft = (id: string, sourceUrl: string | null = "https://github.com/x/pull/1") => ({
  id,
  status: "DRAFT",
  sourceUrl,
  title: `Entrée ${id}`,
});

describe("setChangelogStatusBulk", () => {
  beforeEach(() => vi.clearAllMocks());

  it("publishes every draft in one write, audits each row and purges once", async () => {
    h.queryRaw.mockResolvedValue([draft("a"), draft("b")]);
    const result = await setChangelogStatusBulk(["a", "b"], "PUBLISHED", meta);

    expect(result).toEqual({ ok: true, changed: 2, unchanged: 0 });
    expect(h.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["a", "b"] } },
      data: { status: "PUBLISHED" },
    });
    expect(h.auditCreateMany.mock.calls[0]![0].data).toHaveLength(2);
    expect(h.revalidateTags).toHaveBeenCalledTimes(1);
  });

  it("refuses the whole batch when one entry has no source, and names it", async () => {
    h.queryRaw.mockResolvedValue([draft("a"), draft("b", null)]);
    const result = await setChangelogStatusBulk(["a", "b"], "PUBLISHED", meta);

    expect(result).toEqual({ ok: false, reason: "NO_SOURCE", titles: ["Entrée b"] });
    expect(h.updateMany).not.toHaveBeenCalled();
    expect(h.auditCreateMany).not.toHaveBeenCalled();
    expect(h.revalidateTags).not.toHaveBeenCalled();
  });

  it("refuses the batch when an entry disappeared", async () => {
    h.queryRaw.mockResolvedValue([draft("a")]);
    const result = await setChangelogStatusBulk(["a", "b"], "PUBLISHED", meta);
    expect(result).toEqual({ ok: false, reason: "MISSING", count: 1 });
    expect(h.updateMany).not.toHaveBeenCalled();
  });

  it("writes and purges nothing when every entry already has the status", async () => {
    h.queryRaw.mockResolvedValue([{ ...draft("a"), status: "PUBLISHED" }]);
    const result = await setChangelogStatusBulk(["a"], "PUBLISHED", meta);

    expect(result).toEqual({ ok: true, changed: 0, unchanged: 1 });
    expect(h.updateMany).not.toHaveBeenCalled();
    expect(h.revalidateTags).not.toHaveBeenCalled();
  });

  it("unpublishes without asking for a source", async () => {
    h.queryRaw.mockResolvedValue([{ ...draft("a", null), status: "PUBLISHED" }]);
    const result = await setChangelogStatusBulk(["a"], "DRAFT", meta);
    expect(result).toEqual({ ok: true, changed: 1, unchanged: 0 });
  });
});
