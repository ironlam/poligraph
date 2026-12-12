import { beforeEach, describe, expect, it, vi } from "vitest";

const affairFindFirst = vi.fn();
const redirectFindUnique = vi.fn();

vi.mock("@/lib/db", () => ({
  db: {
    affair: { findFirst: (args: unknown) => affairFindFirst(args) },
    publicIdRedirect: { findUnique: (args: unknown) => redirectFindUnique(args) },
  },
}));

import { resolvePublicId } from "@/lib/public-ids/resolver";

beforeEach(() => {
  affairFindFirst.mockReset();
  redirectFindUnique.mockReset().mockResolvedValue(null);
});

describe("resolvePublicId, affaires (RGPD art. 10)", () => {
  it("ne cherche qu'une affaire publiée", async () => {
    affairFindFirst.mockResolvedValue({ slug: "affaire-publiee" });

    const resolved = await resolvePublicId("AF-000542");

    expect(resolved?.canonicalPath).toBe("/affaires/affaire-publiee");
    expect(affairFindFirst).toHaveBeenCalledWith({
      where: { publicId: "AF-000542", publicationStatus: "PUBLISHED" },
      select: { slug: true },
    });
  });

  it("ne révèle pas le slug d'une affaire non publiée", async () => {
    // La base ne renvoie rien sous le filtre PUBLISHED : brouillon, rejet ou retrait.
    affairFindFirst.mockResolvedValue(null);

    expect(await resolvePublicId("AF-000543")).toBeNull();
  });
});
