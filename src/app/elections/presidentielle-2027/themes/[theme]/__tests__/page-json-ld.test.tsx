import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/elections/FactCheckThemeBridgeLoader", () => ({
  FactCheckThemeBridgeLoader: () => null,
}));
vi.mock("@/components/elections/ParliamentThemeBridgeLoader", () => ({
  ParliamentThemeBridgeLoader: () => null,
}));
vi.mock("@/lib/data/subject-page", () => ({ getSubjectPageData: vi.fn() }));
vi.mock("../_components/SubjectComparison", () => ({ SubjectComparison: () => null }));

import { getSubjectPageData } from "@/lib/data/subject-page";
import SubjectPage from "../page";

const mockGet = vi.mocked(getSubjectPageData);

function props(theme: string) {
  return { params: Promise.resolve({ theme }) };
}

beforeEach(() => {
  mockGet.mockReset();
});

// #1573: the theme page exposed its breadcrumb only. One CollectionPage and one ItemList of the
// candidates who propose something, once the page is indexable; never a second BreadcrumbList.
describe("données structurées de la page thème", () => {
  const candidate = (slug: string | null, measures: number) => ({
    candidate: { candidateName: `Nom ${slug}`, politicianSlug: slug },
    measures: Array.from({ length: measures }, (_, i) => ({ id: `${slug}-${i}` })),
  });

  async function jsonLdTypes(publishable: boolean) {
    mockGet.mockResolvedValue({
      publishable,
      totalMeasuresOnTheme: 3,
      lastReviewedAt: new Date("2026-12-01T00:00:00Z"),
      candidates: [candidate("alix-dupont", 2), candidate("bea-martin", 0), candidate(null, 1)],
    } as never);
    const { container } = render(await SubjectPage(props("sante")));
    return [...container.querySelectorAll('script[type="application/ld+json"]')].map(
      (node) => JSON.parse(node.textContent ?? "{}") as Record<string, unknown>
    );
  }

  it("décrit la collection et ses candidats une fois la page publiable", async () => {
    const entries = await jsonLdTypes(true);
    expect(entries.map((entry) => entry["@type"]).sort()).toEqual([
      "BreadcrumbList",
      "CollectionPage",
      "ItemList",
    ]);
    const list = entries.find((entry) => entry["@type"] === "ItemList")!;
    expect(list.numberOfItems).toBe(1);
  });

  it("ne publie que le fil d'Ariane sous le seuil", async () => {
    const entries = await jsonLdTypes(false);
    expect(entries.map((entry) => entry["@type"])).toEqual(["BreadcrumbList"]);
  });
});
