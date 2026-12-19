import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What `generateStaticParams` hands to Next at build time. Two rules: a page that is not public is
 * not prebuilt, and a null slug never reaches Next, which rejects it and fails the whole build
 * (lived on the party pages, 2026-09-10).
 */

const politicianFindMany = vi.fn();
const dossierFindMany = vi.fn();
vi.mock("@/lib/db", () => ({
  db: {
    politician: { findMany: (args: unknown) => politicianFindMany(args) },
    legislativeDossier: { findMany: (args: unknown) => dossierFindMany(args) },
  },
}));
vi.mock("@/lib/data/dossier-aliases", () => ({ getDossierAliasMatches: vi.fn() }));

import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { getPrebuiltPoliticianSlugs } from "@/lib/data/politician-static-params";
import { getPrebuiltDossierSlugs } from "@/lib/data/dossier-detail";

beforeEach(() => {
  politicianFindMany.mockReset();
  dossierFindMany.mockReset();
});

describe("pages construites au build", () => {
  it("ne retient que les fiches politiques publiées", async () => {
    politicianFindMany.mockResolvedValue([{ slug: "a" }, { slug: "b" }]);

    await expect(getPrebuiltPoliticianSlugs()).resolves.toEqual(["a", "b"]);
    expect(politicianFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: PUBLIC_POLITICIAN_WHERE, take: 50 })
    );
  });

  it("demande à la base les seuls dossiers qui ont un slug", async () => {
    dossierFindMany.mockResolvedValue([{ slug: "loi-a" }]);

    await getPrebuiltDossierSlugs();
    expect(dossierFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { slug: { not: null } }, take: 50 })
    );
  });

  it("écarte un dossier sans slug au lieu de casser la collecte des pages", async () => {
    dossierFindMany.mockResolvedValue([{ slug: "loi-a" }, { slug: null }, { slug: "loi-b" }]);

    await expect(getPrebuiltDossierSlugs()).resolves.toEqual(["loi-a", "loi-b"]);
  });
});
