import { beforeEach, describe, expect, it, vi } from "vitest";
import { correctMandateSchema } from "@/lib/security/schemas/mandate";

const h = vi.hoisted(() => ({
  lock: vi.fn(),
  find: vi.fn(),
  current: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/lib/db", () => {
  const tx = {
    $queryRaw: h.lock,
    mandate: { findUnique: h.find, findFirst: h.current, update: h.update, delete: h.remove },
    auditLog: { create: h.audit },
  };
  return { db: { $transaction: (fn: (value: typeof tx) => unknown) => fn(tx) } };
});
import { correctMandate } from "../correct";

const meta = { ip: "203.0.113.1", userAgent: "test" };
const updatedAt = new Date("2026-12-06T12:00:00Z");
const existing = {
  id: "m1",
  politicianId: "p1",
  type: "DEPUTE_EUROPEEN",
  title: "député européen",
  institution: "Parlement européen",
  isCurrent: true,
  source: "WIKIDATA",
  externalId: "wikidata-false-term",
  startDate: new Date("2026-10-08Z"),
  updatedAt,
  governmentData: null,
  localData: null,
  europeanData: { id: "e1" },
  parliamentaryData: null,
};
const evidence = {
  politicianId: "p1",
  expectedUpdatedAt: updatedAt.toISOString(),
  reason: "Mandat terminé selon le Parlement européen.",
  sourceUrl: "https://www.europarl.europa.eu/example",
};
const correction = {
  action: "CORRECT" as const,
  ...evidence,
  title: "Député européen",
  institution: "Parlement européen",
  startDate: "2019",
  endDate: "2024-07",
  isCurrent: false,
  officialUrl: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  h.lock.mockResolvedValue([{ slug: "brice-hortefeux" }]);
  h.find.mockResolvedValue(existing);
  h.current.mockResolvedValue(null);
  h.update.mockResolvedValue({ ...existing, isCurrent: false });
});

describe("mandate correction validation", () => {
  it.each([
    { ...correction, reason: "" },
    { ...correction, sourceUrl: "javascript:alert(1)" },
    { ...correction, startDate: "2026-02-30" },
    { ...correction, endDate: "2018" },
    { ...correction, isCurrent: true },
    { ...correction, type: "SENATEUR" },
  ])("rejects invalid or out-of-scope correction %j", (input) => {
    expect(correctMandateSchema.safeParse(input).success).toBe(false);
  });
  it.each(["2024", "2024-06"])(
    "accepts an end known as %s for a term begun on 9 June 2024",
    (endDate) => {
      expect(
        correctMandateSchema.safeParse({ ...correction, startDate: "2024-06-09", endDate }).success
      ).toBe(true);
    }
  );
  it("rejects an end period entirely before the start", () => {
    expect(
      correctMandateSchema.safeParse({ ...correction, startDate: "2024-06-09", endDate: "2024-05" })
        .success
    ).toBe(false);
  });
  it("allows a closed term with unknown end, without making it current", () => {
    expect(correctMandateSchema.safeParse({ ...correction, endDate: null }).success).toBe(true);
  });
});

describe("correctMandate", () => {
  it("corrects dates with their precision and audits the full before/after record", async () => {
    await correctMandate("m1", correction, meta);
    expect(h.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          title: correction.title,
          institution: correction.institution,
          startDate: new Date("2019-01-01Z"),
          startDatePrecision: "YEAR",
          endDate: new Date("2024-07-01Z"),
          endDatePrecision: "MONTH",
          isCurrent: false,
          sourceUrl: evidence.sourceUrl,
          officialUrl: null,
        },
      })
    );
    expect(h.audit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "UPDATE",
        entityType: "Mandate",
        entityId: "m1",
        ipAddress: meta.ip,
        changes: expect.objectContaining({
          before: expect.objectContaining({
            externalId: existing.externalId,
            europeanData: { id: "e1" },
          }),
          after: expect.any(Object),
          reason: evidence.reason,
          evidenceUrl: evidence.sourceUrl,
        }),
      }),
    });
  });
  it("does not infer current status from an unknown end", async () => {
    await correctMandate("m1", { ...correction, endDate: null }, meta);
    expect(h.update.mock.calls[0]![0].data).toMatchObject({ endDate: null, isCurrent: false });
  });
  it("removes a false imported term and preserves its extensions in the audit", async () => {
    const result = await correctMandate("m1", { action: "REMOVE", ...evidence }, meta);
    expect(result.kind).toBe("saved");
    expect(h.remove).toHaveBeenCalledWith({ where: { id: "m1" } });
    expect(h.audit.mock.calls[0]![0].data.changes).toMatchObject({
      before: { externalId: existing.externalId, europeanData: { id: "e1" } },
      after: null,
    });
  });
  it.each([
    [null, "not-found"],
    [{ ...existing, politicianId: "p2" }, "not-found"],
    [{ ...existing, updatedAt: new Date("2026-12-06T12:01:00Z") }, "conflict"],
    [{ ...existing, type: "MINISTRE" }, "dedicated-editor"],
    [{ ...existing, type: "PRESIDENT_PARTI" }, "dedicated-editor"],
  ])("rejects %j without any mutation", async (row, kind) => {
    h.find.mockResolvedValue(row);
    expect(await correctMandate("m1", correction, meta)).toEqual({ kind });
    expect(h.update).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });
  it("does not activate a second current parliamentary mandate", async () => {
    h.find.mockResolvedValue({ ...existing, type: "DEPUTE" });
    h.current.mockResolvedValue({ id: "other" });
    expect(
      await correctMandate("m1", { ...correction, isCurrent: true, endDate: null }, meta)
    ).toEqual({ kind: "already-current" });
    expect(h.update).not.toHaveBeenCalled();
  });
  it("propagates an audit failure to roll the transaction back", async () => {
    h.audit.mockRejectedValueOnce(new Error("audit unavailable"));
    await expect(correctMandate("m1", correction, meta)).rejects.toThrow("audit unavailable");
  });
});
