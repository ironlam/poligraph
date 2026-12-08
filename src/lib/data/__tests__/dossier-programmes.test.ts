import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ links: vi.fn(), election: vi.fn() }));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: { measureDossierLink: { findMany: mocks.links }, election: { findUnique: mocks.election } },
}));
import { cacheTag } from "next/cache";
import { getDossierProgrammes } from "../dossier-programmes";
import { PUBLIC_PRESIDENTIAL_MEASURE_WHERE } from "@/lib/presidentielle/publication";
it("keeps only reviewed links to the current public revision and uses the public corpus gate", async () => {
  mocks.election.mockResolvedValue({ id: "e" });
  const link = {
    applicableRevisionId: "r",
    measureQuote: "Citation",
    rationale: "Motif",
    measure: {
      slug: "m",
      publishedRevisionId: "r",
      candidacy: { politician: { slug: "p", fullName: "Personne" } },
    },
  };
  mocks.links.mockResolvedValue([
    link,
    { ...link, applicableRevisionId: "old" },
    { ...link, measure: { ...link.measure, candidacy: null } },
  ]);
  expect(await getDossierProgrammes("d")).toEqual([
    {
      slug: "m",
      quote: "Citation",
      rationale: "Motif",
      candidateSlug: "p",
      candidateName: "Personne",
    },
  ]);
  expect(mocks.links.mock.calls[0]![0].where).toEqual({
    dossierId: "d",
    measure: { is: { ...PUBLIC_PRESIDENTIAL_MEASURE_WHERE, electionId: "e" } },
  });
  mocks.election.mockResolvedValue(null);
  expect(await getDossierProgrammes("d")).toEqual([]);
});

it("lists for the sitemap the dossiers whose page shows a measure, under the same gate", async () => {
  const { getDossierIdsWithProgrammes } = await import("../dossier-programmes");
  mocks.election.mockResolvedValue({ id: "e" });
  const link = {
    dossierId: "shown",
    applicableRevisionId: "r",
    measure: { publishedRevisionId: "r", candidacy: { politician: { id: "p" } } },
  };
  mocks.links.mockResolvedValue([
    link,
    { ...link, dossierId: "old-revision", applicableRevisionId: "old" },
    { ...link, dossierId: "no-candidacy", measure: { ...link.measure, candidacy: null } },
  ]);
  expect(await getDossierIdsWithProgrammes()).toEqual(["shown"]);
  // The tags the measure and candidacy writes invalidate, so the sitemap shard follows them.
  expect(vi.mocked(cacheTag)).toHaveBeenCalledWith(
    "dossiers",
    "election-measures:e",
    "election-candidacies:e"
  );
  expect(mocks.links.mock.calls.at(-1)![0].where).toEqual({
    measure: { is: { ...PUBLIC_PRESIDENTIAL_MEASURE_WHERE, electionId: "e" } },
  });
});
