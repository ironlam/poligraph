import { describe, expect, it, vi } from "vitest";

const { deleteMany } = vi.hoisted(() => ({ deleteMany: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { searchQueryLog: { deleteMany } } }));

import { purgeSearchQueryLog, SEARCH_LOG_RETENTION_DAYS } from "./purge-search-log";

describe("purgeSearchQueryLog", () => {
  it("supprime seulement les recherches plus anciennes que la durée de conservation", async () => {
    deleteMany.mockResolvedValueOnce({ count: 12 });
    const now = new Date("2026-11-29T00:00:00Z");
    expect(await purgeSearchQueryLog(now)).toEqual({ deleted: 12 });
    const cutoff = deleteMany.mock.calls[0]![0].where.createdAt.lt as Date;
    expect(cutoff.toISOString()).toBe("2026-08-31T00:00:00.000Z");
    expect(SEARCH_LOG_RETENTION_DAYS).toBe(90);
  });
});
