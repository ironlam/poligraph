import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const h = vi.hoisted(() => ({
  authenticated: vi.fn(),
  review: vi.fn(),
  tag: vi.fn(),
  path: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ isAuthenticated: h.authenticated }));
vi.mock("next/cache", () => ({ revalidateTag: h.tag, revalidatePath: h.path }));
vi.mock("@/lib/factchecks/review-financial-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/factchecks/review-financial-context")>()),
  reviewFinancialContext: h.review,
}));
// Importing the domain error class must not create a real database client in this unit suite.
vi.mock("@/lib/db", () => ({ db: {} }));
import { POST } from "./route";
import { FinancialContextError } from "@/lib/factchecks/review-financial-context";
const context = { params: Promise.resolve({ id: "fc" }) };
const body = { action: "remove", politicianId: "subject", expectedReviewedAt: null };
const req = (value: unknown) =>
  new NextRequest("https://poligraph.fr/api/admin/factchecks/fc/hatvp", {
    method: "POST",
    body: JSON.stringify(value),
  });
beforeEach(() => {
  vi.clearAllMocks();
  h.authenticated.mockResolvedValue(true);
  h.review.mockResolvedValue({ slug: "test", reviewedAt: null });
});
describe("financial reference admin endpoint", () => {
  it("refuses an unauthenticated write", async () => {
    h.authenticated.mockResolvedValue(false);
    expect((await POST(req(body), context)).status).toBe(401);
    expect(h.review).not.toHaveBeenCalled();
  });
  it("validates inputs before calling the domain guard", async () => {
    expect((await POST(req({ action: "validate" }), context)).status).toBe(400);
    expect(h.review).not.toHaveBeenCalled();
  });
  it("expires only the target detail page after an audited write", async () => {
    expect((await POST(req(body), context)).status).toBe(200);
    expect(h.tag).toHaveBeenCalledExactlyOnceWith("factcheck:test", { expire: 0 });
    expect(h.path).toHaveBeenCalledWith("/factchecks/test");
  });
  it("does not purge caches on a rejected or conflicting review", async () => {
    h.review.mockRejectedValue(new FinancialContextError("Rechargez", 409));
    expect((await POST(req(body), context)).status).toBe(409);
    expect(h.tag).not.toHaveBeenCalled();
  });
});
