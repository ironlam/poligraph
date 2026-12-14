import { beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.fn();
const update = vi.fn();
const searchBrave = vi.fn();

vi.mock("@/lib/db", () => ({
  db: {
    affair: { findUnique: (a: unknown) => findUnique(a), update: (a: unknown) => update(a) },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/api/brave-search", () => ({
  searchBrave: (q: string) => searchBrave(q),
  buildAffairSearchQuery: () => "q",
}));
vi.mock("@/lib/api/anthropic", () => ({ callAnthropic: vi.fn(), extractToolUse: vi.fn() }));
vi.mock("@/lib/cache", () => ({ invalidateEntity: vi.fn() }));
vi.mock("@/lib/politicians/profile-snapshot/request", () => ({ requestProfileRefresh: vi.fn() }));

import {
  ENRICHMENT_REFUSED_NOT_DRAFT,
  enrichAffair,
  isEnrichableStatus,
} from "@/services/affair-enrichment";

function affair(publicationStatus: string) {
  return {
    id: "a1",
    title: "Titre",
    description: "Description",
    status: "MISE_EN_EXAMEN",
    category: "CORRUPTION",
    publicationStatus,
    politician: { fullName: "Jean Dupont", slug: "jean-dupont" },
    sources: [],
    moderationReviews: [],
  };
}

beforeEach(() => {
  findUnique.mockReset();
  update.mockReset();
  searchBrave.mockReset().mockResolvedValue([]);
});

describe("enrichAffair, brouillons seuls (RGPD art. 10)", () => {
  it.each(["PUBLISHED", "ARCHIVED", "EXCLUDED", "REJECTED"])(
    "refuse une affaire %s sans chercher ni écrire",
    async (status) => {
      findUnique.mockResolvedValue(affair(status));

      const result = await enrichAffair("a1");

      expect(result.enriched).toBe(false);
      expect(result.reasoning).toBe(ENRICHMENT_REFUSED_NOT_DRAFT);
      expect(searchBrave).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    }
  );

  it("laisse passer un brouillon jusqu'à la recherche", async () => {
    findUnique.mockResolvedValue(affair("DRAFT"));

    await enrichAffair("a1");

    expect(searchBrave).toHaveBeenCalledTimes(1);
  });

  it("n'accepte que DRAFT", () => {
    expect(isEnrichableStatus("DRAFT")).toBe(true);
    expect(isEnrichableStatus("PUBLISHED")).toBe(false);
  });
});
