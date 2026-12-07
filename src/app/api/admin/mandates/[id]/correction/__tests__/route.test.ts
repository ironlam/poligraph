import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({
  auth: vi.fn(),
  correct: vi.fn(),
  refresh: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ isAuthenticated: h.auth }));
vi.mock("@/lib/mandates/correct", () => ({ correctMandate: h.correct }));
vi.mock("@/lib/cache", () => ({ invalidateEntity: h.invalidate }));
vi.mock("@/lib/politicians/profile-snapshot/moderation", () => ({
  refreshProfilesForModeration: h.refresh,
}));
import { POST } from "../route";
const body = {
  action: "REMOVE",
  politicianId: "p1",
  expectedUpdatedAt: "2026-12-06T12:00:00Z",
  reason: "Mandat importé à tort.",
  sourceUrl: "https://www.europarl.europa.eu/example",
};
const call = (input: unknown = body) =>
  POST(
    {
      json: async () => input,
      url: "https://poligraph.fr/api/admin/mandates/m1/correction",
      headers: new Headers(),
    } as never,
    { params: Promise.resolve({ id: "m1" }) }
  );
beforeEach(() => {
  vi.clearAllMocks();
  h.auth.mockResolvedValue(true);
  h.correct.mockResolvedValue({ kind: "saved", politicianId: "p1", slug: "brice-hortefeux" });
});
describe("POST mandate correction", () => {
  it("rejects unauthenticated callers before processing the body", async () => {
    h.auth.mockResolvedValue(false);
    expect((await call()).status).toBe(401);
    expect(h.correct).not.toHaveBeenCalled();
  });
  it("requires evidence and a reason before writing", async () => {
    expect((await call({ ...body, reason: "" })).status).toBe(400);
    expect(h.correct).not.toHaveBeenCalled();
  });
  it("refreshes the profile and invalidates caches after the committed correction", async () => {
    expect((await call()).status).toBe(200);
    expect(h.refresh).toHaveBeenCalledWith({ politicianIds: ["p1"] }, "admin:mandat-corrigé");
    expect(h.invalidate.mock.calls).toEqual([
      ["mandate"],
      ["politician", "brice-hortefeux"],
      ["election"],
      ["election-2026"],
      ["party"],
      ["vote"],
    ]);
  });
  it.each([
    ["not-found", 404],
    ["conflict", 409],
    ["dedicated-editor", 409],
    ["already-current", 409],
  ])("rejects %s without refreshing", async (kind, status) => {
    h.correct.mockResolvedValue({ kind });
    expect((await call()).status).toBe(status);
    expect(h.refresh).not.toHaveBeenCalled();
    expect(h.invalidate).not.toHaveBeenCalled();
  });
});
