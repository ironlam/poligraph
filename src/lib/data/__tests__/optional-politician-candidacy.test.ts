vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { unstable_rethrow: actual.unstable_rethrow };
});
import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ election: vi.fn(), capture: vi.fn() }));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({ captureException: mocks.capture }));
vi.mock("@/lib/db", () => ({ db: { election: { findUnique: mocks.election } } }));
import {
  getOptionalPoliticianPresidentialCandidacy,
  getPoliticianPresidentialCandidacy,
} from "../politician-candidacy";
describe("optional profile candidacy", () => {
  it("reports a failed secondary read and leaves the strict candidate read failing", async () => {
    const error = new Error("P2023 unknown enum");
    mocks.election.mockRejectedValue(error);
    expect(await getOptionalPoliticianPresidentialCandidacy("p")).toBeNull();
    expect(mocks.capture).toHaveBeenCalledWith(error, { tags: { block: "politician-candidacy" } });
    await expect(getPoliticianPresidentialCandidacy("p")).rejects.toThrow(error);
    mocks.election.mockResolvedValue(null);
    expect(await getOptionalPoliticianPresidentialCandidacy("p")).toBeNull();
  });
});

it("preserves framework control flow", async () => {
  const error = Object.assign(new Error("redirect"), { digest: "NEXT_REDIRECT;replace;/;307;" });
  mocks.election.mockRejectedValue(error);
  await expect(getOptionalPoliticianPresidentialCandidacy("p")).rejects.toBe(error);
});
