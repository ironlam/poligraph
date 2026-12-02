import { describe, expect, it, vi } from "vitest";

const { affairCaseFindUnique, cacheTag, cacheLife } = vi.hoisted(() => ({
  affairCaseFindUnique: vi.fn(),
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));

vi.mock("next/cache", () => ({ cacheTag, cacheLife }));
vi.mock("@/lib/db", () => ({ db: { affairCase: { findUnique: affairCaseFindUnique } } }));

import { getPublicAffairCase } from "../affair-case";

describe("getPublicAffairCase cache tags", () => {
  // The page stores members' names, photos and death dates: an admin edit of a politician
  // purges "politicians" only, so the dossier must carry that tag as well as "affairs".
  it("depends on both the affairs and the politicians tags", async () => {
    affairCaseFindUnique.mockResolvedValue(null);
    await getPublicAffairCase("dossier-test");
    const tags = cacheTag.mock.calls.flat();
    expect(tags).toContain("affairs");
    expect(tags).toContain("politicians");
  });
});
