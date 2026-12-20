import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  affairCount: vi.fn(),
  getPublicPartyMetadataBySlug: vi.fn(),
  getCondamnations: vi.fn(),
  getPartiesWithAffairs: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: { affair: { count: mocks.affairCount } },
}));
vi.mock("@/lib/data/affairs", () => ({
  getPartiesWithAffairs: mocks.getPartiesWithAffairs,
  getPublicPartyMetadataBySlug: mocks.getPublicPartyMetadataBySlug,
}));
// getConvictionTotals stays real: the assertions below read the `where` it sends to
// `db.affair.count`.
vi.mock("@/lib/data/condamnations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/data/condamnations")>()),
  getCondamnations: mocks.getCondamnations,
  getCondamnationsStatsByParty: vi.fn(),
}));

import Page, { generateMetadata } from "./page";
import { renderToStaticMarkup } from "react-dom/server";
import { ATTRIBUTION_ROWS } from "@/lib/affairs/__tests__/fixtures/attribution";
import { evaluateWhere } from "@/lib/affairs/__tests__/fixtures/evaluate-where";

const metadataForParty = (parti?: string) =>
  generateMetadata({
    searchParams: Promise.resolve(parti ? { parti } : {}),
  });

describe("metadata /affaires/condamnations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.affairCount.mockResolvedValue(0);
    mocks.getPublicPartyMetadataBySlug.mockResolvedValue(null);
    mocks.getPartiesWithAffairs.mockResolvedValue([]);
    mocks.getCondamnations.mockResolvedValue({ affairs: [], total: 57, totalPages: 2, page: 1 });
  });

  it("rend une metadata générique identique pour un parti caché et un parti inexistant", async () => {
    const hidden = await metadataForParty("parti-interne");
    const missing = await metadataForParty("parti-inexistant");

    expect(hidden).toEqual(missing);
    expect(hidden.alternates?.canonical).toBe("/affaires/condamnations");
    expect(JSON.stringify(hidden)).not.toContain("parti-interne");
    expect(JSON.stringify(hidden)).not.toContain("Parti interne");
  });

  it("conserve la metadata spécifique d'un parti public", async () => {
    mocks.getPublicPartyMetadataBySlug.mockResolvedValue({
      name: "Parti public",
      shortName: "PP",
    });

    const metadata = await metadataForParty("parti-public");

    expect(metadata.title).toContain("Parti public (PP)");
    expect(metadata.alternates?.canonical).toBe("/affaires/parti/parti-public");
    // The root template appends the brand to `title` only: it shipped twice before.
    expect(metadata.title).not.toContain("| Poligraph");
    expect((metadata.openGraph as { title?: string } | undefined)?.title).toContain("| Poligraph");
  });

  it("construit la description avec les deux compteurs limités aux personnalités publiées", async () => {
    mocks.affairCount.mockImplementation(async (args: { where?: Record<string, unknown> }) => {
      const where = args.where ?? {};
      const sharesPublicBoundary =
        where.publicationStatus === "PUBLISHED" &&
        JSON.stringify(where.politician) === JSON.stringify({ publicationStatus: "PUBLISHED" });

      if (!sharesPublicBoundary) return 99;
      const statuses = (where.status as { in: string[] }).in;
      if (statuses.length === 1 && statuses[0] === "CONDAMNATION_DEFINITIVE") return 1;
      return 2;
    });

    const metadata = await metadataForParty();

    expect(metadata.description).toContain(
      "1 responsables politiques français condamnés définitivement et 2 en première instance"
    );
    expect(metadata.description).not.toContain("99");
    expect(mocks.affairCount).toHaveBeenCalledTimes(2);
    // Les deux compteurs ne retiennent que la condamnation pénale de la personne mise en cause.
    const [definitive, nonDefinitive] = mocks.affairCount.mock.calls.map(
      (call) => (call[0] as { where: Record<string, unknown> }).where
    );
    const matched = (where: Record<string, unknown>) =>
      ATTRIBUTION_ROWS.filter((row) => evaluateWhere(row, where)).map((row) => row.key);
    expect(matched(definitive!)).toEqual(["directPenalConvicted"]);
    expect(matched({ ...nonDefinitive!, status: "CONDAMNATION_DEFINITIVE" })).toEqual([
      "directPenalConvicted",
    ]);
    // Le pourvoi en cassation fait partie du groupe non définitif de la liste : sans lui, la
    // description annonçait moins de condamnations que la page.
    expect(nonDefinitive!.status).toEqual({
      in: [
        "CONDAMNATION_PREMIERE_INSTANCE",
        "APPEL_EN_COURS",
        "CONDAMNATION_EN_APPEL",
        "POURVOI_EN_CASSATION",
      ],
    });
  });

  it("limite les compteurs de la description au mandat filtré, comme la liste", async () => {
    await generateMetadata({ searchParams: Promise.resolve({ mandat: "senateur" }) });

    for (const call of mocks.affairCount.mock.calls) {
      const where = (call[0] as { where: { politician: unknown } }).where;
      expect(where.politician).toMatchObject({
        mandates: { some: { type: { in: ["SENATEUR"] } } },
      });
    }
  });
  it.each([
    {},
    { certainty: "etabli" },
    { mandat: "depute", certainty: "etabli" },
    { view: "stats" },
  ])(
    "préserve toutes les métadonnées SEO du périmètre %j quel que soit le tri ou la page",
    async (filters) => {
      const base = await generateMetadata({ searchParams: Promise.resolve(filters) });
      for (const sort of ["recent", "date", "severity", "nom", "invalide"]) {
        const sorted = await generateMetadata({
          searchParams: Promise.resolve({ ...filters, sort, page: "2" }),
        });
        expect(sorted).toEqual(base);
        expect(sorted.robots).toBeUndefined();
        expect(String(sorted.alternates?.canonical)).not.toMatch(/sort=|page=/);
      }
    }
  );
  it("rend des liens de pagination serveur qui conservent les filtres et le tri", async () => {
    const html = renderToStaticMarkup(
      await Page({
        searchParams: Promise.resolve({ certainty: "etabli", sort: "severity", mandat: "depute" }),
      })
    );
    expect(html).toContain('aria-label="Pagination"');
    expect(html).toContain(
      'href="/affaires/condamnations?mandat=depute&amp;certainty=etabli&amp;sort=severity&amp;page=2"'
    );
    expect(mocks.getCondamnations).toHaveBeenCalledWith(
      expect.objectContaining({ certainty: "etabli", sort: "severity", page: 1 })
    );
  });

  it("utilise le classement récent sans changer l’URL d’entrée historique", async () => {
    await Page({ searchParams: Promise.resolve({ certainty: "etabli" }) });
    expect(mocks.getCondamnations).toHaveBeenCalledWith(
      expect.objectContaining({ certainty: "etabli", sort: "recent" })
    );
  });
});
