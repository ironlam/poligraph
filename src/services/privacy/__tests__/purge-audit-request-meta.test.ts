import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";

vi.mock("@/lib/db", () => ({
  db: { auditLog: { updateMany: vi.fn() } },
}));

import { db } from "@/lib/db";
import { auditRequestMetaCutoff, purgeAuditRequestMeta } from "../purge-audit-request-meta";

const updateMany = db.auditLog.updateMany as unknown as Mock;

beforeEach(() => vi.clearAllMocks());

describe("auditRequestMetaCutoff", () => {
  it("goes back six months", () => {
    expect(auditRequestMetaCutoff(new Date("2026-12-29T10:00:00Z")).toISOString()).toBe(
      "2026-06-29T10:00:00.000Z"
    );
  });
});

describe("purgeAuditRequestMeta", () => {
  it("clears only the request metadata of old rows that still hold some", async () => {
    updateMany.mockResolvedValue({ count: 3 });
    const now = new Date("2026-12-29T10:00:00Z");

    await expect(purgeAuditRequestMeta(now)).resolves.toEqual({ cleared: 3 });

    const args = updateMany.mock.calls[0]![0];
    expect(args.where.createdAt).toEqual({ lt: auditRequestMetaCutoff(now) });
    expect(args.where.OR).toEqual([{ ipAddress: { not: null } }, { userAgent: { not: null } }]);
    expect(args.data).toEqual({ ipAddress: null, userAgent: null });
  });
});
